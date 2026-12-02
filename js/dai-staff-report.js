// DPC Hub · js/dai-staff-report.js · v1.1 · 02/12/26 · with an area or Head of Area chosen, the list adds staff in those areas with no DA&I response yet (not trained), ticked by default
// v1.0 · 02/12/26 · Word reports for one member of staff or a whole team
//
// From DA&I progress > By person: the people shown (after the filters,
// including a Head of Area with all their areas) are listed with a tick
// box each. Download one person's report, or one Word document for
// everyone ticked, each person starting on a new page.
// The staff profile's DA&I card has a download button for that person.
//
// Each person's report: name, area and Head of Area; their three
// development priorities; Health Check baseline; confidence at
// registration and by element; recommended support; support they asked
// for; their reflections; evidence logged with them; and their area's
// Action Plan. Their personal targets to December are not included.
//
// Names are in the report: it is for Graeme to share with the person or
// their Head of Area. Arial 12pt, real headings, table header rows marked
// (reports.js helpers), no dashes or interpuncts in the text.
//
// Public: daiStaffReportPanelHTML(people), daiStaffReportWire(root),
//         daiStaffReportButtonHTML(staffId)

let _dsrOff = new Set();   // staffIds unticked for the team report
let _dsrBound = false;

// ── Text clean-up for documents shared with others ────────────
function _dsrClean(v) {
  return String(v == null ? '' : v)
    .replace(/\s+[—–]\s+/g, ', ')
    .replace(/[—–]/g, '-')
    .replace(/\s*·\s*/g, ', ')
    .replace(/\r\n?/g, '\n').trim();
}
function _dsrFile(v) { return _dsrClean(v).replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80); }

// ── Gather one person's data ──────────────────────────────────
function _dsrHC(staffId) {
  const reviews = (typeof _hcGetReviewsForStaff === 'function' ? _hcGetReviewsForStaff(staffId) : []).slice().sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  if (!reviews.length) return '';
  const avg = r => { const v = Object.values(r.domains || {}).map(d => d.avgScore).filter(x => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const first = reviews[0], last = reviews[reviews.length - 1], a = avg(first), b = avg(last);
  if (reviews.length === 1 || a == null || b == null) return `Health Check baseline: ${a == null ? 'no score' : a.toFixed(1)} (${_daiFmtDate(first.date)}). One review on record, so nothing to compare against yet.`;
  return `Health Check baseline: ${a.toFixed(1)} (${_daiFmtDate(first.date)}). Latest: ${b.toFixed(1)} (${_daiFmtDate(last.date)}), a change of ${(b - a >= 0 ? '+' : '') + (b - a).toFixed(1)} across ${reviews.length} reviews.`;
}

function _dsrPerson(staffId) {
  const s = _daiStaffList().find(x => x.staffId === staffId) || { staffId, name: 'Unknown' };
  const area = _daiAreaList().find(a => a.areaCode === s.areaCode) || null;
  const { regs, refls } = daiGetStaffSummary(staffId);
  const reg = regs[regs.length - 1] || null, refl = refls[refls.length - 1] || null;
  const evidence = typeof _devStore === 'function'
    ? _devStore().filter(e => (e.staffIds || []).includes(staffId)).sort((a, b) => (b.date || '').localeCompare(a.date || '')) : [];
  return {
    s, area, reg, refl,
    hoa: area && area.hoaName ? area.hoaName : '',
    priorities: (s.developmentPriorities || []).map(x => String(x || '').trim()).filter(Boolean).slice(0, 3),
    hc: _dsrHC(staffId),
    before: reg ? _daiBefore(reg) : null,
    after: refl ? _daiAfter(refl) : null,
    els: refl ? _daiElements(refl) : {},
    support: typeof daiSupportForStaff === 'function' ? daiSupportForStaff(staffId) : [],
    evidence,
    plan: s.areaCode && typeof daiPlanLatest === 'function' ? daiPlanLatest(s.areaCode) : null,
    none: !reg && !refl,
  };
}

// ── Word building ─────────────────────────────────────────────
function _dsrH2(docx, text) {
  const { Paragraph, TextRun, HeadingLevel } = docx;
  return new Paragraph({ heading: HeadingLevel.HEADING_2, spacing: { before: 240, after: 100 }, children: [new TextRun(_dsrClean(text))] });
}
function _dsrLabelled(docx, label, text) {
  const { Paragraph, TextRun } = docx;
  return new Paragraph({ spacing: { after: 100 }, children: [new TextRun({ text: `${label}: `, bold: true }), new TextRun(_dsrClean(text))] });
}
function _dsrWord(n) { return n == null ? 'not given' : `${n} of 5, ${DAI_SCALE_WORDS[n].toLowerCase()}`; }

// One person's section. pageBreak starts it on a new page (team report).
function _dsrPersonBlocks(docx, d, opts) {
  const { Paragraph, TextRun, HeadingLevel } = docx;
  const P = t => _repDocPara(docx, _dsrClean(t), { spacing: { after: 100 } });
  const B = items => _repDocBullets(docx, items.map(_dsrClean));
  const out = [];
  const areaText = d.s.areaCode ? `${d.s.areaCode}${d.area ? `, ${d.area.areaName}` : ''}` : 'No area recorded';
  out.push(new Paragraph({ heading: opts.team ? HeadingLevel.HEADING_1 : HeadingLevel.TITLE, pageBreakBefore: !!opts.pageBreak, spacing: { after: 120 }, children: [new TextRun(_dsrClean(d.s.name || 'Unknown'))] }));
  out.push(new Paragraph({ spacing: { after: 200 }, children: [new TextRun({ text: _dsrClean(`${areaText}${d.s.role ? `. ${d.s.role}` : ''}${d.hoa ? `. Head of Area: ${d.hoa}` : ''}.`), italics: true })] }));

  out.push(_dsrH2(docx, 'Development priorities'));
  if (d.priorities.length) d.priorities.forEach((p, i) => out.push(P(`${i + 1}. ${p}`)));
  else out.push(P('No development priorities recorded yet.'));
  if (d.hc) out.push(P(d.hc));

  out.push(_dsrH2(docx, 'Confidence'));
  if (d.none) {
    out.push(P('Not trained yet. There is no registration for the Digital Accessibility and Inclusion training and no "How\'s it going" response for this person in the Hub.'));
  } else {
  out.push(_dsrLabelled(docx, 'Overall confidence at registration', `${_dsrWord(d.before)}${d.reg && d.reg.when ? ` (${_daiFmtDate(d.reg.when)})` : ''}.`));
  out.push(_dsrLabelled(docx, 'Element confidence, "How\'s it going"', `${d.after == null ? (d.refl ? 'no ratings given' : 'no response yet') : `${_daiFmt(d.after)} of 5 on average`}${d.refl && d.refl.when ? ` (${_daiFmtDate(d.refl.when)})` : ''}.`));
  if (d.refl && Object.keys(d.els).length) {
    out.push(_repDocTable(docx, ['Element', 'Rating', 'In words'],
      DAI_ELEMENTS.map(e => [e.label, d.els[e.id] == null ? 'Not rated' : `${d.els[e.id]} of 5`, d.els[e.id] == null ? '' : DAI_SCALE_WORDS[d.els[e.id]]]), [4200, 1600, 3200]));
  }

  }
  if (!d.none) {
  out.push(_dsrH2(docx, 'Recommended support'));
  if (d.support.length) out.push(...B(d.support.map(n => `${DSU_FORMATS[n.format]} on ${n.themeLabel} (${n.band.toLowerCase()} urgency; ${n.why})`)));
  else out.push(P('No support recommended from their ratings.'));
  if (d.refl && (d.refl.supportWanted || d.refl.supportDetail)) {
    const asked = (d.refl.supportWanted || '').split(/;|\n/).map(x => x.trim()).filter(Boolean).join(', ');
    if (asked) out.push(_dsrLabelled(docx, 'Support they asked for', asked));
    if (d.refl.supportDetail) out.push(_dsrLabelled(docx, 'What for', d.refl.supportDetail));
  }

  }
  if (d.refl && (d.refl.takeaway || d.refl.tried || d.refl.why)) {
    out.push(_dsrH2(docx, 'Their reflections'));
    if (d.refl.takeaway) out.push(_dsrLabelled(docx, 'Took away', d.refl.takeaway));
    if (d.refl.tried) out.push(_dsrLabelled(docx, 'Tried since', d.refl.tried));
    if (d.refl.why) out.push(_dsrLabelled(docx, 'Why it matters to them', d.refl.why));
  }

  out.push(_dsrH2(docx, `Evidence with this person (${d.evidence.length})`));
  if (d.evidence.length) {
    out.push(_repDocTable(docx, ['Date', 'Type', 'What', 'Notes'],
      d.evidence.map(e => [_daiFmtDate(e.date), _devType(e.type).label, _dsrClean(e.title), _dsrClean(e.notes || '')]), [1500, 1800, 2700, 3000]));
  } else out.push(P('None logged yet.'));

  if (opts.withPlan !== false) {
    out.push(_dsrH2(docx, 'Their area\'s Action Plan'));
    const p = d.plan;
    out.push(P(p ? `${d.s.areaCode} plan submitted ${_daiFmtDate(p.dateCompleted) || _daiFmtDate(p.when)}. Taking next: ${p.takingNext || 'not stated'}.${p.milestones.filter(m => m.willBeTrue).length ? ` Milestones: ${p.milestones.filter(m => m.willBeTrue).map(m => `${m.date ? _daiFmtDate(m.date) : (m.dateText || `milestone ${m.n}`)}, ${m.willBeTrue.replace(/\n+/g, '; ')}`).join('. ')}.` : ''}` : 'No Area Action Plan in the Hub yet.'));
  }
  return out;
}

function _dsrDoc(docx, title, children) {
  const { Document } = docx;
  return new Document({
    title, creator: 'DPC Hub',
    styles: { default: { document: { run: { font: 'Arial', size: 24 }, paragraph: { spacing: { line: 300 } } } } },
    sections: [{ properties: { page: { margin: { top: 1440, bottom: 1440, left: 1440, right: 1440 } } }, children }],
    numbering: _repDocNumberingConfig(docx),
  });
}

// One person.
function daiStaffReportOne(staffId) {
  const docx = window.docx;
  if (!docx) throw new Error('The Word library did not load. Refresh the Hub and try again.');
  const d = _dsrPerson(staffId);
  const children = [
    ..._dsrPersonBlocks(docx, d, {}),
    _repDocPara(docx, `Prepared ${_daiFmtDate(todayISO())} by the Digital Pedagogy Coach.`, { italics: true, spacing: { before: 300 } }),
  ];
  _repDownloadDoc(docx, _dsrDoc(docx, `DA&I report: ${_dsrClean(d.s.name)}`, children), `DA&I report - ${_dsrFile(d.s.name)} - ${todayISO()}.docx`);
  return d.s.name;
}

// Several people in one document.
function daiStaffReportTeam(staffIds, label) {
  const docx = window.docx;
  if (!docx) throw new Error('The Word library did not load. Refresh the Hub and try again.');
  if (!staffIds.length) throw new Error('Tick at least one person.');
  const people = staffIds.map(_dsrPerson).sort((a, b) => (a.s.areaCode || '').localeCompare(b.s.areaCode || '') || (a.s.name || '').localeCompare(b.s.name || ''));
  const title = `Digital Accessibility and Inclusion: team report${label ? ` for ${label}` : ''}`;
  const children = [
    _repDocTitle(docx, _dsrClean(title)),
    _repDocPara(docx, `Prepared ${_daiFmtDate(todayISO())}. ${people.length} member${people.length === 1 ? '' : 's'} of staff, each on their own page after this summary. ${people.filter(d => !d.none).length} trained or responded; ${people.filter(d => d.none).length} not trained yet.`, { italics: true, spacing: { after: 200 } }),
    _repDocSectionHeading(docx, 'Summary'),
    _repDocTable(docx, ['Name', 'Area', 'Overall at registration', 'Element average', 'Recommended support'],
      people.map(d => [_dsrClean(d.s.name), d.s.areaCode || '', d.none ? 'Not trained yet' : d.before == null ? 'Not given' : `${d.before} of 5`, d.after == null ? (d.refl ? 'No ratings' : 'No response') : `${_daiFmt(d.after)} of 5`,
        d.support.length ? d.support.map(n => `${DSU_FORMATS[n.format]} on ${n.themeLabel}`).join('; ') : 'None']), [2200, 1000, 1500, 1500, 2800]),
  ];
  // Area plans once each, in the summary, not repeated per person.
  const codes = [...new Set(people.map(d => d.s.areaCode).filter(Boolean))];
  const planLines = codes.map(c => { const p = typeof daiPlanLatest === 'function' ? daiPlanLatest(c) : null; return `${c}: ${p ? `plan submitted ${_daiFmtDate(p.dateCompleted) || _daiFmtDate(p.when)}, taking next ${p.takingNext || 'not stated'}` : 'no Area Action Plan yet'}.`; });
  if (planLines.length) { children.push(_repDocSectionHeading(docx, 'Area Action Plans')); children.push(..._repDocBullets(docx, planLines.map(_dsrClean))); }
  people.forEach(d => children.push(..._dsrPersonBlocks(docx, d, { team: true, pageBreak: true, withPlan: false })));
  _repDownloadDoc(docx, _dsrDoc(docx, _dsrClean(title), children), `DA&I team report - ${_dsrFile(label || 'selected staff')} - ${todayISO()}.docx`);
  return people.length;
}

// ── UI ────────────────────────────────────────────────────────
function daiStaffReportButtonHTML(staffId) {
  return `<p style="margin-top:var(--space-md);"><button type="button" class="btn btn--secondary btn--sm" data-dsr-one="${_daiEsc(staffId)}">Download their report (Word)</button>
    <span role="status" aria-live="polite" data-dsr-msg="${_daiEsc(staffId)}" style="font-size:var(--text-sm);color:var(--color-teal);margin-left:var(--space-sm);"></span></p>`;
}

// people: the filtered list shown on the By person tab.
// Staff in the chosen areas with no DA&I response at all (not trained yet).
// Only when an area or Head of Area is chosen, and not while filtering by
// element or confidence, which they have no scores for.
function _dsrUntrained(people) {
  const f = typeof _ddFilter !== 'undefined' ? _ddFilter : {};
  if (!f.area || f.element || f.conf) return [];
  const have = new Set(people.map(p => p.staffId));
  const q = String(f.q || '').trim().toLowerCase();
  return _daiStaffList().filter(s => !have.has(s.staffId) && _ddAreaMatch(s.areaCode || '', f.area)
    && !(s.tracker && s.tracker.onLatest === false)
    && (!q || String(s.name || '').toLowerCase().includes(q))
    && (!f.campus || (typeof _ddCampus === 'function' && _ddCampus({ staffId: s.staffId, areaCode: s.areaCode }) === f.campus)))
    .map(s => ({ staffId: s.staffId, name: s.name || 'Unknown', areaCode: s.areaCode || '', untrained: true }));
}

function daiStaffReportPanelHTML(people) {
  const extra = _dsrUntrained(people);
  people = people.concat(extra);
  const list = people.slice().sort((a, b) => (a.areaCode || '').localeCompare(b.areaCode || '') || a.name.localeCompare(b.name));
  const on = list.filter(p => !_dsrOff.has(p.staffId)).length;
  const label = typeof daiDashAreaLabel === 'function' ? daiDashAreaLabel() : '';
  return `<details id="dsr-panel" style="border:1px solid var(--color-border);border-radius:var(--radius-md);padding:var(--space-md);margin-bottom:var(--space-lg);background:var(--color-white);"${_dsrOpen ? ' open' : ''}>
    <summary style="cursor:pointer;font-size:var(--text-base);font-weight:var(--font-bold);color:var(--color-navy);min-height:24px;">Staff reports (Word)</summary>
    <p style="font-size:var(--text-sm);color:var(--color-slate);margin:var(--space-sm) 0;max-width:75ch;">Each report has the person's development priorities, Health Check baseline, confidence, recommended support, the support they asked for, their reflections, evidence and their area's Action Plan. Use the filters above to choose a team or a Head of Area, then untick anyone to leave out.</p>
    <p style="font-size:var(--text-sm);color:var(--color-slate);margin:0 0 var(--space-sm);max-width:75ch;">${_ddFilterHas('area') ? (extra.length ? `Includes ${extra.length} ${extra.length === 1 ? 'person' : 'people'} in ${extra.length === 1 ? 'this team' : 'these areas'} not trained yet (no DA&amp;I response), marked below.` : 'Everyone in these areas has a DA&amp;I response.') : 'Choose an area or Head of Area to add the staff there who are not trained yet.'}${extra.length === 0 && (_ddFilterHas('element') || _ddFilterHas('conf')) ? ' Staff not trained yet are left out while filtering by element or confidence.' : ''}</p>
    ${list.length ? `
    <fieldset style="border:none;padding:0;margin:0;">
      <legend style="font-size:var(--text-sm);font-weight:var(--font-bold);color:var(--color-navy);margin-bottom:var(--space-xs);">People in the team report${label ? `: ${_daiEsc(label)}` : ''}</legend>
      <p style="display:flex;gap:var(--space-sm);flex-wrap:wrap;margin-bottom:var(--space-sm);">
        <button type="button" class="btn btn--ghost btn--sm" data-dsr-all="1">Tick everyone</button>
        <button type="button" class="btn btn--ghost btn--sm" data-dsr-all="0">Untick everyone</button>
      </p>
      <ul style="list-style:none;margin:0;padding:0;max-height:420px;overflow-y:auto;border-top:1px solid var(--color-border);" tabindex="0" aria-label="People, scrollable list">
        ${list.map(p => `<li style="display:flex;align-items:center;justify-content:space-between;gap:var(--space-sm);padding:var(--space-xs) 0;border-bottom:1px solid var(--color-border);font-size:var(--text-sm);">
          <label style="display:flex;align-items:center;gap:var(--space-sm);min-height:32px;cursor:pointer;">
            <input type="checkbox" data-dsr-tick="${_daiEsc(p.staffId)}"${_dsrOff.has(p.staffId) ? '' : ' checked'} style="width:20px;height:20px;">
            <span>${_daiEsc(p.name)} <span style="color:var(--color-muted);">${_daiEsc(p.areaCode || 'No area')}</span>${p.untrained ? ' <span style="color:var(--color-red);font-weight:bold;">Not trained yet</span>' : ''}</span></label>
          <button type="button" class="btn btn--ghost btn--sm" data-dsr-one="${_daiEsc(p.staffId)}" aria-label="Download report for ${_daiEsc(p.name)}">Report</button>
        </li>`).join('')}
      </ul>
    </fieldset>
    <p style="margin-top:var(--space-md);"><button type="button" class="btn btn--primary" data-dsr-team>Download team report (<span data-dsr-count>${on}</span> ticked)</button></p>
    <p id="dsr-status" role="status" aria-live="polite" style="font-size:var(--text-sm);color:var(--color-slate);min-height:1.2em;margin-top:var(--space-xs);"></p>`
    : '<p style="font-size:var(--text-sm);color:var(--color-muted);">No one matches the filters.</p>'}
  </details>`;
}
let _dsrOpen = false;
function _ddFilterHas(k) { return typeof _ddFilter !== 'undefined' && !!_ddFilter[k]; }

function _dsrSay(staffId, text) {
  const el = staffId ? document.querySelector(`[data-dsr-msg="${CSS.escape(staffId)}"]`) : null;
  const target = el || document.getElementById('dsr-status');
  if (target) target.textContent = text;
}

function daiStaffReportWire(root) {
  const panel = root && root.querySelector('#dsr-panel');
  if (panel) panel.addEventListener('toggle', () => { _dsrOpen = panel.open; });
  _dsrBind();
}
function _dsrBind() {
  if (_dsrBound || typeof document === 'undefined') return;
  _dsrBound = true;
  // Delegated, so the staff profile button works too.
  document.addEventListener('click', ev => {
    const one = ev.target.closest('[data-dsr-one]');
    if (one) {
      const id = one.getAttribute('data-dsr-one');
      try { const n = daiStaffReportOne(id); _dsrSay(id, `Report for ${n} downloaded.`); }
      catch (e) { _dsrSay(id, 'The report could not be built: ' + (e.message || e)); }
      return;
    }
    const all = ev.target.closest('[data-dsr-all]');
    if (all) {
      const tick = all.getAttribute('data-dsr-all') === '1';
      document.querySelectorAll('[data-dsr-tick]').forEach(cb => { cb.checked = tick; if (tick) _dsrOff.delete(cb.dataset.dsrTick); else _dsrOff.add(cb.dataset.dsrTick); });
      _dsrCount();
      _dsrSay('', tick ? 'Everyone ticked.' : 'Everyone unticked.');
      return;
    }
    const team = ev.target.closest('[data-dsr-team]');
    if (team) {
      const ids = [...document.querySelectorAll('[data-dsr-tick]')].filter(cb => cb.checked).map(cb => cb.dataset.dsrTick);
      try {
        const n = daiStaffReportTeam(ids, typeof daiDashAreaLabel === 'function' ? daiDashAreaLabel() : '');
        _dsrSay('', `Team report downloaded with ${n} ${n === 1 ? 'person' : 'people'}.`);
      } catch (e) { _dsrSay('', 'The report could not be built: ' + (e.message || e)); }
    }
  });
  document.addEventListener('change', ev => {
    const cb = ev.target.closest && ev.target.closest('[data-dsr-tick]');
    if (!cb) return;
    if (cb.checked) _dsrOff.delete(cb.dataset.dsrTick); else _dsrOff.add(cb.dataset.dsrTick);
    _dsrCount();
  });
}
function _dsrCount() {
  const n = [...document.querySelectorAll('[data-dsr-tick]')].filter(cb => cb.checked).length;
  const el = document.querySelector('[data-dsr-count]');
  if (el) el.textContent = n;
}
_dsrBind();
