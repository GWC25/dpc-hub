/* ================================================================
   century.js · DPC Hub · v1.2 · 15/12/26 · toggle between "Learners assessed" and "Everyone in scope": levels shown out of the official number in scope (estimated from the Century mix, with a range, unless a scope list makes them exact); age bands as rates with margins; reliability note
   v1.1 · 15/12/26 · headline uses the official college completion figure (QSR) when entered; levels can be counted for the official cohort from a list of student numbers held in memory only
   v1.0 · 11/12/26
   Home > Century: learners' digital skills from the Digital Learning
   Team's Century "Digital Skills Smart Initial Assessment".

   Data
     Uses the totals inspection.js keeps (inspStore().century), so the
     Century tab, the Inspection evidence page and the Word report all
     read one copy. Import here or on the Inspection evidence page.
     Totals only: no learner IDs, student numbers or dates of birth.

   What the export can and cannot show (checked 11/12/26)
     Can: who was set it, who completed it, suggested level (Entry,
     E3, L1) and sub-level (Below E3, Lower, Middle, Higher), age band,
     month completed.
     Cannot: curriculum area (every learner is in one cohort, "CROSS
     COLLEGE IA"), progress (one assessment only, no reassessment),
     anything above Level 1 (the assessment's highest result is L1
     Higher).
   ================================================================ */

const CEN_LEVELS = [
  { key: 'Entry Below E3', label: 'Below Entry 3', band: 'below' },
  { key: 'E3 Lower', label: 'Entry 3 Lower', band: 'below' },
  { key: 'E3 Middle', label: 'Entry 3 Middle', band: 'below' },
  { key: 'E3 Higher', label: 'Entry 3 Higher', band: 'below' },
  { key: 'L1 Lower', label: 'Level 1 Lower', band: 'l1' },
  { key: 'L1 Middle', label: 'Level 1 Middle', band: 'l1' },
  { key: 'L1 Higher', label: 'Level 1 Higher (top of the assessment)', band: 'l1' },
];

let _cenView = 'assessed';

// Figures for the "Everyone in scope" view. Without a scope list the Century
// level mix is applied to the official number completed, so counts are
// estimates; the range covers the Century results that may be outside scope.
function _cenScopeFigures(c) {
  const o = c.official;
  if (!o || !o.inScope || !c.completed) return null;
  const exact = !!c.scope, O = o.completed, S = o.inScope;
  const k = exact ? 1 : O / c.completed;
  const est = v => Math.round(v * k);
  const extra = exact ? 0 : Math.max(0, c.completed - O);
  const lo = Math.max(0, c.belowL1 - extra), hi = Math.min(c.belowL1, O);
  const rows = CEN_LEVELS.map(l => ({ label: l.label, v: est((c.sub && c.sub[l.key]) || 0), band: l.band }));
  // Keep the rounded estimates adding up to the official number completed.
  if (!exact) { const diff = O - rows.reduce((t, r) => t + r.v, 0); if (diff) rows.reduce((a, r) => (r.v > a.v ? r : a)).v += diff; }
  const below = rows.filter(r => r.band === 'below').reduce((t, r) => t + r.v, 0);
  return { exact, S, O, notAssessed: Math.max(0, S - O), rows, below, atL1: rows.filter(r => r.band === 'l1').reduce((t, r) => t + r.v, 0),
    range: extra ? [Math.round(100 * lo / S), Math.round(100 * hi / S)] : null, extra };
}

// Rate within a group, with a 95% margin of error in percentage points.
function _cenRate(k, n) {
  if (!n) return { p: 0, m: 0 };
  const p = k / n;
  return { p: Math.round(100 * p), m: Math.round(196 * Math.sqrt(p * (1 - p) / n)) };
}
function _cenInTen(lo, hi) {
  const a = Math.max(0, Math.round(lo / 10)), b = Math.min(10, Math.round(hi / 10));
  return a === b ? `about ${a} in 10` : `roughly ${a} to ${b} in 10`;
}

function initCentury() {
  const main = document.getElementById('main-content');
  const host = document.createElement('div');
  host.id = 'cen-root';
  main.appendChild(host);
  _cenRender();
}

function _cenRender() {
  const host = document.getElementById('cen-root');
  if (!host) return;
  const c = typeof inspStore === 'function' ? inspStore().century : null;
  const card = 'background:var(--color-white);border:1px solid var(--color-border);border-radius:12px;padding:20px;box-sizing:border-box;margin-bottom:16px;';
  const h2 = 'margin:0 0 6px;font-size:var(--text-xl);font-weight:var(--font-bold);color:var(--color-navy);';
  const sub = 'margin:0 0 14px;font-size:var(--text-sm);color:var(--color-slate);max-width:85ch;';
  const th = 'text-align:left;padding:8px;border-bottom:2px solid var(--color-border);color:var(--color-navy);';
  const td = 'padding:8px;border-bottom:1px solid var(--color-border);color:var(--color-slate);';
  const esc = s => (typeof _iEsc === 'function' ? _iEsc(s) : String(s));
  const pct = (n, d) => (typeof _iPct === 'function' ? _iPct(n, d) : (d ? Math.round(100 * n / d) + '%' : '0%'));

  const head = `<div style="display:flex;justify-content:space-between;gap:16px;flex-wrap:wrap;align-items:flex-start;margin-bottom:16px;">
    <div><h1 style="font-size:var(--text-2xl);font-weight:var(--font-bold);color:var(--color-navy);margin:0 0 6px;">Century: learners' digital skills</h1>
    <p style="${sub}margin-bottom:0;">The Digital Learning Team's Century Digital Skills Smart Initial Assessment. Totals only: no learner IDs, student numbers or dates of birth are kept.${c ? ` Imported ${esc(_iDate(c.importedAt))} from ${esc(c.fileName || 'the markbook')}.` : ''}</p></div>
    <button type="button" class="btn ${c ? 'btn--secondary' : 'btn--primary'} btn--sm" id="cen-import-btn">${c ? 'Import a newer markbook' : 'Import Century markbook'}</button>
    <input type="file" id="cen-file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden>
  </div><p id="cen-msg" role="status" aria-live="polite" style="${sub}font-weight:700;"></p>`;

  if (!c || !c.completed) {
    host.innerHTML = head + `<section style="${card}"><h2 style="${h2}">No Century data yet</h2><p style="${sub}">Import the markbook export (.xlsx) from Century to see learners' starting levels.</p></section>`;
    _cenWire(host); return;
  }

  const n = k => (c.sub && c.sub[k]) || 0;
  const hl = inspCenturyHeadline(c), o = c.official || {};
  const fmt = v => Number(v || 0).toLocaleString('en-GB');
  const basis = c.scope
    ? `Levels count only learners in the official scope: ${fmt(c.scope.matched)} of the ${fmt(c.scope.listed)} student numbers on ${esc(c.scope.fileName || 'the scope list')} were found in Century; ${fmt(c.scope.outside)} Century rows outside the scope were left out.`
    : `Levels are counted from every learner with a Century result (${fmt(c.completed)}). The official count may cover a slightly different group, so levels will be close to, not exactly, the official cohort. To match it exactly, add the scope list below.`;
  const below = c.belowL1, atL1 = c.completed - c.belowL1;
  const e3h = n('E3 Higher');
  const tile = (big, label, note) => `<div style="flex:1 1 180px;${card}margin:0;"><p style="margin:0;font-size:32px;font-weight:700;color:var(--color-navy);">${big}</p><p style="margin:4px 0 0;font-weight:700;color:var(--color-navy);">${label}</p>${note ? `<p style="margin:4px 0 0;font-size:var(--text-sm);color:var(--color-slate);">${note}</p>` : ''}</div>`;
  const ages = Object.keys(c.byAge || {}).sort();
  const months = Object.keys(c.byMonth || {}).sort();

  const sf = _cenScopeFigures(c);
  if (!sf) _cenView = 'assessed';
  const scopeView = _cenView === 'scope';
  const tag = sf && !sf.exact ? ' <span style="display:inline-block;font-size:var(--text-xs);font-weight:700;background:var(--color-amber);color:#fff;border-radius:4px;padding:1px 6px;vertical-align:middle;">Estimate</span>' : '';
  const sp = v => sf ? (100 * v / sf.S).toFixed(0) + '%' : '';
  const toggle = `<div role="group" aria-label="Show figures for" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:12px;">
      <span style="font-size:var(--text-sm);font-weight:700;color:var(--color-navy);">Show figures for:</span>
      <button type="button" class="btn btn--sm ${scopeView ? 'btn--ghost' : 'btn--primary'}" data-cen-view="assessed" aria-pressed="${!scopeView}">Learners assessed (Century, ${fmt(c.completed)})</button>
      <button type="button" class="btn btn--sm ${scopeView ? 'btn--primary' : 'btn--ghost'}" data-cen-view="scope" aria-pressed="${scopeView}" ${sf ? '' : 'disabled aria-describedby="cen-view-why"'}>Everyone in scope${sf ? ` (${fmt(sf.S)})` : ''}</button>
      ${sf ? '' : '<span id="cen-view-why" style="font-size:var(--text-sm);color:var(--color-slate);">Add the official figure below to see everyone in scope.</span>'}
    </div>`;
  const tiles = scopeView ? `
        ${tile(hl.pct, 'completed the Digital IA', `${fmt(hl.completed)} of ${fmt(hl.total)} learners (${esc(hl.note)}).`)}
        ${tile(sp(sf.below), 'below Level 1' + tag, `${sf.exact ? '' : 'About '}${fmt(sf.below)} of ${fmt(sf.S)} in scope${sf.range ? `. Likely range ${sf.range[0]}% to ${sf.range[1]}%` : ''}.`)}
        ${tile(sp(sf.atL1), 'at Level 1' + tag, `${sf.exact ? '' : 'About '}${fmt(sf.atL1)} of ${fmt(sf.S)} in scope.`)}
        ${tile(sp(sf.notAssessed), 'not yet assessed', `${fmt(sf.notAssessed)} of ${fmt(sf.S)} in scope have no result.`)}` : null;
  host.innerHTML = head + `
    <section aria-labelledby="cen-head-h" style="margin-bottom:16px;">
      <h2 id="cen-head-h" class="sr-only">Headline figures</h2>
      ${toggle}
      <div style="display:flex;gap:12px;flex-wrap:wrap;">
        ${tiles || `${tile(hl.pct, 'completed the Digital IA', `${fmt(hl.completed)} of ${fmt(hl.total)} learners (${esc(hl.note)}).${hl.published ? ` The source shows ${hl.published}%, which does not match ${fmt(hl.completed)} of ${fmt(hl.total)}: it may be an average of area percentages.` : ''}${hl.official ? '' : ` ${fmt(c.notStarted)} not started, ${c.inProgress} in progress.`}`)}
        ${tile(pct(below, c.completed), 'below Level 1', `${below.toLocaleString('en-GB')} learners at Entry 3 or below`)}
        ${tile(pct(atL1, c.completed), 'at Level 1', `${atL1.toLocaleString('en-GB')} learners`)}
        ${tile(pct(e3h, c.completed), 'close to Level 1', `${e3h.toLocaleString('en-GB')} learners at Entry 3 Higher`)}`}
      </div>
    </section>

    <section style="${card}" aria-labelledby="cen-lv-h">
      <h2 id="cen-lv-h" style="${h2}">Starting levels</h2>
      <p style="${sub}"><strong>${scopeView ? (sf.exact
        ? `Out of all ${fmt(sf.S)} learners in scope. Counted exactly from the scope list.`
        : `Out of all ${fmt(sf.S)} learners in scope. Estimate: the level mix from ${fmt(c.completed)} Century results is applied to the ${fmt(sf.O)} official completions, so counts are rounded and approximate.`) : basis}</strong></p>
      <p style="${sub}">${scopeView ? 'Every learner in scope, by suggested level and sub-level, with those not yet assessed as their own row.' : 'Learners who completed the assessment, by suggested level and sub-level.'} The assessment does not go above Level 1, so "above Level 1" cannot be shown; Level 1 Higher is its top result.</p>
      ${scopeView ? _cenScopeTable(c, sf, { th, td, esc, fmt }) : `<div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;font-size:var(--text-sm);">
        <caption class="sr-only">Learners by starting level</caption>
        <thead><tr><th scope="col" style="${th}">Level</th><th scope="col" style="${th}">Learners</th><th scope="col" style="${th}">Share</th><th scope="col" style="${th}width:40%;">Share as a bar</th></tr></thead>
        <tbody>${CEN_LEVELS.map(l => { const v = n(l.key); const p = c.completed ? 100 * v / c.completed : 0; return `<tr>
          <th scope="row" style="${td}text-align:left;">${esc(l.label)}</th><td style="${td}">${v.toLocaleString('en-GB')}</td><td style="${td}">${pct(v, c.completed)}</td>
          <td style="${td}"><div aria-hidden="true" style="height:14px;border-radius:4px;background:${l.band === 'below' ? 'var(--color-amber)' : 'var(--color-teal)'};width:${Math.max(p, 0.5).toFixed(1)}%;"></div></td></tr>`; }).join('')}
          <tr><th scope="row" style="${td}text-align:left;">Below Level 1, total</th><td style="${td}"><strong>${below.toLocaleString('en-GB')}</strong></td><td style="${td}"><strong>${pct(below, c.completed)}</strong></td><td style="${td}"></td></tr>
          <tr><th scope="row" style="${td}text-align:left;">At Level 1, total</th><td style="${td}"><strong>${atL1.toLocaleString('en-GB')}</strong></td><td style="${td}"><strong>${pct(atL1, c.completed)}</strong></td><td style="${td}"></td></tr>
        </tbody></table></div>`}
      <p style="${sub}margin-top:8px;">Bars: amber for below Level 1, teal for Level 1${scopeView ? ', grey for not yet assessed' : ''}. Every value is also in the table.</p>
    </section>

    <section style="${card}" aria-labelledby="cen-age-h">
      <h2 id="cen-age-h" style="${h2}">By age band</h2>
      ${scopeView ? _cenAgeRates(c, { th, td, esc, fmt, sub }) : `<div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;font-size:var(--text-sm);">
        <caption class="sr-only">Learners who completed, by age band and level</caption>
        <thead><tr><th scope="col" style="${th}">Age band</th><th scope="col" style="${th}">Completed</th><th scope="col" style="${th}">Below Entry 3</th><th scope="col" style="${th}">Entry 3</th><th scope="col" style="${th}">Level 1</th><th scope="col" style="${th}">Below Level 1</th></tr></thead>
        <tbody>${ages.map(a => { const r = c.byAge[a]; const tot = Object.values(r).reduce((x, y) => x + y, 0); const bl = (r.Entry || 0) + (r.E3 || 0);
          return `<tr><th scope="row" style="${td}text-align:left;">${esc(a)}</th><td style="${td}">${tot}</td><td style="${td}">${r.Entry || 0}</td><td style="${td}">${r.E3 || 0}</td><td style="${td}">${r.L1 || 0}</td><td style="${td}"><strong>${pct(bl, tot)}</strong></td></tr>`; }).join('')}</tbody>
      </table></div>
      <p style="${sub}margin-top:8px;">Age on 31 August of the academic year.</p>`}
    </section>

    ${months.length ? `<section style="${card}" aria-labelledby="cen-mo-h">
      <h2 id="cen-mo-h" style="${h2}">When learners completed it</h2>
      <div style="overflow-x:auto;"><table style="border-collapse:collapse;font-size:var(--text-sm);">
        <caption class="sr-only">Completions by month</caption>
        <thead><tr><th scope="col" style="${th}">Month</th><th scope="col" style="${th}">Completed</th></tr></thead>
        <tbody>${months.map(m => `<tr><th scope="row" style="${td}text-align:left;">${esc(new Date(m + '-15T12:00:00').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }))}</th><td style="${td}">${c.byMonth[m]}</td></tr>`).join('')}</tbody>
      </table></div></section>` : ''}

    <section style="${card}" aria-labelledby="cen-off-h">
      <h2 id="cen-off-h" style="${h2}">Official figures and scope</h2>
      <p style="${sub}">Use the college's official completion figure (for example from the QSR) for the headline. Shares at each level are worked out from learners with a result, so they do not change with the number in scope.</p>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px;max-width:820px;">
        <div class="form-group"><label class="form-label" for="cen-off-scope">Learners in scope</label><input id="cen-off-scope" class="form-input" type="number" min="0" inputmode="numeric" value="${o.inScope || ''}"></div>
        <div class="form-group"><label class="form-label" for="cen-off-done">Completed</label><input id="cen-off-done" class="form-input" type="number" min="0" inputmode="numeric" value="${o.completed != null ? o.completed : ''}"></div>
        <div class="form-group"><label class="form-label" for="cen-off-date">Figure as of</label><input id="cen-off-date" class="form-input" type="date" value="${esc(o.asOf || '')}"></div>
        <div class="form-group"><label class="form-label form-label--optional" for="cen-off-pub">Percentage as published</label><input id="cen-off-pub" class="form-input" type="number" min="0" max="100" step="0.01" inputmode="decimal" value="${o.published != null ? o.published : ''}"></div>
        <div class="form-group"><label class="form-label" for="cen-off-src">Source</label><input id="cen-off-src" class="form-input" type="text" value="${esc(o.source || 'QSR')}"></div>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button type="button" class="btn btn--primary btn--sm" id="cen-off-save">Save official figure</button>
        ${hl.official ? '<button type="button" class="btn btn--ghost btn--sm" id="cen-off-clear">Use the Century count instead</button>' : ''}
      </div>
      <h3 style="margin:18px 0 6px;font-size:var(--text-lg);color:var(--color-navy);">Count levels for the official cohort only</h3>
      <p style="${sub}">Choose a spreadsheet with one column of student numbers for the learners in scope, then import the Century markbook again. The list is used in this browser only and is not saved. Only totals are kept.${c.noNumber ? ` ${fmt(c.noNumber)} Century rows have no student number and cannot be matched.` : ''}</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
        <button type="button" class="btn btn--secondary btn--sm" id="cen-scope-btn">Choose scope list</button>
        <input type="file" id="cen-scope-file" accept=".xlsx,.csv" hidden>
        <span id="cen-scope-msg" role="status" aria-live="polite" style="font-size:var(--text-sm);color:var(--color-slate);">${inspCenturyScopeSize() ? `${fmt(inspCenturyScopeSize())} student numbers loaded. Now import the markbook.` : ''}</span>
      </div>
    </section>

    <section style="${card}border-left:6px solid var(--color-amber);" aria-labelledby="cen-rel-h">
      <h2 id="cen-rel-h" style="${h2}">Before claiming these figures as reliable</h2>
      <ul style="margin:0;padding-left:20px;font-size:var(--text-sm);color:var(--color-slate);line-height:1.6;">
        <li><strong>Two counts of learners.</strong> Century has ${fmt(c.completed)} results; the official figure is ${o.completed != null ? fmt(o.completed) : 'not entered yet'}. Which learners are in one and not the other is not known${c.scope ? ', except through the scope list now loaded' : ''}.</li>
        ${hl.published ? `<li><strong>Published percentage.</strong> ${esc(o.source || 'The source')} shows ${hl.published}%, but ${fmt(hl.completed)} of ${fmt(hl.total)} is ${hl.pct}.</li>` : ''}
        ${c.noNumber ? `<li><strong>No student number.</strong> ${fmt(c.noNumber)} Century rows cannot be matched to college records.</li>` : ''}
        <li><strong>Source data.</strong> Check the official count against Power BI or EBS, and get the list of student numbers in scope, so the "Everyone in scope" view can be counted exactly.</li>
      </ul>
    </section>

    <section style="${card}border-left:6px solid var(--color-amber);" aria-labelledby="cen-gap-h">
      <h2 id="cen-gap-h" style="${h2}">What this data cannot show yet</h2>
      <ul style="margin:0;padding-left:20px;font-size:var(--text-sm);color:var(--color-slate);line-height:1.6;">
        <li><strong>Curriculum area.</strong> Every learner is in one cohort ("CROSS COLLEGE IA"), so there is no area or course breakdown. Ask the Digital Learning Team for an export with course or area.</li>
        <li><strong>Improvement.</strong> This is one initial assessment. Progress needs a second assessment later in the year.</li>
        <li><strong>Above Level 1.</strong> The assessment stops at Level 1, so learners working beyond it show as Level 1 Higher.</li>
      </ul>
    </section>`;
  _cenWire(host);
}

function _cenScopeTable(c, sf, u) {
  const { th, td, esc, fmt } = u;
  const rows = sf.rows.concat([{ label: 'Not yet assessed', v: sf.notAssessed, band: 'none' }]);
  const p = v => (100 * v / sf.S).toFixed(0) + '%';
  const bar = { below: 'var(--color-amber)', l1: 'var(--color-teal)', none: '#8a94a0' };
  const below = sf.below, l1 = sf.atL1;
  const a = sf.exact ? '' : 'About ';
  return `<div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;font-size:var(--text-sm);">
    <caption class="sr-only">All learners in scope by starting level${sf.exact ? '' : ', estimated'}</caption>
    <thead><tr><th scope="col" style="${th}">Level</th><th scope="col" style="${th}">Learners${sf.exact ? '' : ' (estimate)'}</th><th scope="col" style="${th}">Share of ${fmt(sf.S)}</th><th scope="col" style="${th}width:40%;">Share as a bar</th></tr></thead>
    <tbody>${rows.map(r => `<tr><th scope="row" style="${td}text-align:left;">${esc(r.label)}</th><td style="${td}">${r.band === 'none' || sf.exact ? '' : 'about '}${fmt(r.v)}</td><td style="${td}">${p(r.v)}</td>
      <td style="${td}"><div aria-hidden="true" style="height:14px;border-radius:4px;background:${bar[r.band]};width:${Math.max(100 * r.v / sf.S, 0.5).toFixed(1)}%;"></div></td></tr>`).join('')}
      <tr><th scope="row" style="${td}text-align:left;">Below Level 1, total</th><td style="${td}"><strong>${a}${fmt(below)}</strong></td><td style="${td}"><strong>${p(below)}</strong>${sf.range ? `<br><span style="font-size:var(--text-xs);">likely ${sf.range[0]}% to ${sf.range[1]}%</span>` : ''}</td><td style="${td}"></td></tr>
      <tr><th scope="row" style="${td}text-align:left;">At Level 1, total</th><td style="${td}"><strong>${a}${fmt(l1)}</strong></td><td style="${td}"><strong>${p(l1)}</strong></td><td style="${td}"></td></tr>
    </tbody></table></div>${sf.range ? `<p style="font-size:var(--text-sm);color:var(--color-slate);margin:8px 0 0;max-width:85ch;">The range: Century has ${fmt(sf.extra)} more results than the official count. If all of them were below Level 1, or none were, the share of everyone in scope below Level 1 would be between ${sf.range[0]}% and ${sf.range[1]}%.</p>` : ''}`;
}

function _cenAgeRates(c, u) {
  const { th, td, esc, fmt, sub } = u;
  const ages = Object.keys(c.byAge || {}).sort();
  return `<p style="${sub}">Ages are only known for learners who were assessed, so this view shows the rate within each age band rather than a share of everyone in scope. The margin is how far the true rate could reasonably be either way. Small groups have wide margins.</p>
    <div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;font-size:var(--text-sm);">
    <caption class="sr-only">Share below Level 1 by age band, with margin of error</caption>
    <thead><tr><th scope="col" style="${th}">Age band</th><th scope="col" style="${th}">Learners assessed</th><th scope="col" style="${th}">Below Level 1</th><th scope="col" style="${th}">Margin</th><th scope="col" style="${th}">In plain words</th></tr></thead>
    <tbody>${ages.map(a => { const r = c.byAge[a]; const tot = Object.values(r).reduce((x, y) => x + y, 0); const bl = (r.Entry || 0) + (r.E3 || 0); const q = _cenRate(bl, tot);
      const small = tot < 200;
      return `<tr><th scope="row" style="${td}text-align:left;">${esc(a)}</th><td style="${td}">${fmt(tot)}</td><td style="${td}"><strong>${q.p}%</strong></td><td style="${td}">plus or minus ${q.m} points</td>
        <td style="${td}">${_cenInTen(q.p - q.m, q.p + q.m)}${small ? '. Small group: treat with caution' : ''}</td></tr>`; }).join('')}</tbody>
    </table></div>`;
}

function _cenWire(host) {
  host.querySelectorAll('[data-cen-view]').forEach(b => b.addEventListener('click', () => {
    if (b.disabled) return;
    _cenView = b.dataset.cenView; _cenRender();
    document.querySelector(`[data-cen-view="${_cenView}"]`)?.focus();
  }));
  const num = id => { const v = (host.querySelector('#' + id) || {}).value; return v === '' || v == null ? 0 : Number(v); };
  host.querySelector('#cen-off-save')?.addEventListener('click', () => {
    try {
      inspSetCenturyOfficial(num('cen-off-scope'), num('cen-off-done'), host.querySelector('#cen-off-date').value, host.querySelector('#cen-off-src').value.trim(), num('cen-off-pub'));
      _cenRender(); UI.showToast('success', 'Official figure saved.'); document.getElementById('cen-off-h')?.focus();
    } catch (err) { UI.showToast('error', 'Not saved: ' + err.message); }
  });
  host.querySelector('#cen-off-clear')?.addEventListener('click', () => { inspSetCenturyOfficial(0); _cenRender(); UI.showToast('success', 'Headline now uses the Century count.'); });
  const sf = host.querySelector('#cen-scope-file');
  host.querySelector('#cen-scope-btn')?.addEventListener('click', () => sf.click());
  sf?.addEventListener('change', async () => {
    const file = sf.files && sf.files[0]; if (!file) return;
    try { const k = await inspLoadCenturyScope(file); const m = host.querySelector('#cen-scope-msg'); if (m) m.textContent = `${k.toLocaleString('en-GB')} student numbers loaded. Now import the markbook.`; host.querySelector('#cen-import-btn')?.focus(); }
    catch (err) { UI.showToast('error', 'Could not read that list: ' + err.message); }
    sf.value = '';
  });
  const f = host.querySelector('#cen-file');
  host.querySelector('#cen-import-btn')?.addEventListener('click', () => f.click());
  f?.addEventListener('change', async () => {
    const file = f.files && f.files[0]; if (!file) return;
    try {
      const c = await inspImportCentury(file);
      _cenRender();
      const m = document.getElementById('cen-msg');
      if (m) m.textContent = c.scope ? `Imported for the official scope: ${c.completed} learners with a result (${c.scope.outside} outside the scope left out). Totals only were kept.` : `Imported: ${c.completed} of ${c.total} learners completed. Totals only were kept.`;
      document.getElementById('cen-import-btn')?.focus();
    } catch (err) { UI.showToast('error', 'Could not read that markbook: ' + (typeof _iEsc === 'function' ? _iEsc(err.message) : err.message)); }
    f.value = '';
  });
}

if (typeof module !== 'undefined' && module.exports) module.exports = { initCentury, CEN_LEVELS };
