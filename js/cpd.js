// DPC Hub · js/cpd.js · v1.3 · 30/11/26 · leads with CPD delivered: every session you have delivered (CPD Delivered entries plus training logged through Quick Capture, notes and the Claude inbox), by term, with people trained you can add where missing
// v1.2 · 25/11/26 · CPD entries can arrive from the Claude inbox; My CPD shows summary, how it fits, resource link and focus
// v1.1 · 02/10/26 · Session RAG-2 — CPD now saves to OneDrive (was never marked dirty); Teach Meet flag, attendance register by area, satisfaction
// v1.0 · July 2026
// CPD module. DPC personal CPD log. Planned training. CPD delivered to areas/individuals.

function initCPD() {
  const main = document.getElementById('main-content');
  main.innerHTML = `
    <div id="banner-container" aria-live="polite"></div>
    <h1 style="font-size:var(--text-2xl);font-weight:var(--font-bold);color:var(--color-navy);margin-bottom:var(--space-lg);">CPD</h1>

    <!-- Tabs -->
    <div role="tablist" style="display:flex;border-bottom:2px solid var(--color-border);margin-bottom:var(--space-xl);">
      ${['delivered','my-cpd','planned'].map((tab,i)=>`
        <button role="tab" type="button" data-cpd-tab="${tab}" aria-selected="${i===0?'true':'false'}"
          style="padding:10px 20px;border:none;border-bottom:3px solid ${i===0?'var(--color-teal)':'transparent'};background:none;cursor:pointer;font:${i===0?'bold':''} var(--text-base) Arial,sans-serif;color:${i===0?'var(--color-teal)':'var(--color-muted)'};min-height:44px;">
          ${({'my-cpd':'My CPD',planned:'Planned Training',delivered:'CPD I have delivered'})[tab]}
        </button>`).join('')}
    </div>
    <div id="cpd-panel"></div>

    <!-- CPD entry modal -->
    <div id="cpd-modal" role="dialog" aria-modal="true" aria-labelledby="cpd-modal-title" style="
      display:none;position:fixed;inset:0;background:rgba(0,0,0,0.5);
      z-index:600;align-items:center;justify-content:center;padding:var(--space-lg);">
      <div style="background:var(--color-white);border-radius:var(--radius-lg);box-shadow:var(--shadow-lg);width:100%;max-width:540px;max-height:90vh;overflow-y:auto;padding:var(--space-xl);">
        <div style="display:flex;align-items:flex-start;justify-content:space-between;margin-bottom:var(--space-lg);">
          <h2 id="cpd-modal-title" style="font-size:var(--text-xl);font-weight:var(--font-bold);color:var(--color-navy);"></h2>
          <button id="cpd-modal-close" type="button" aria-label="Close" style="background:none;border:none;cursor:pointer;font-size:24px;color:var(--color-muted);min-width:44px;min-height:44px;display:flex;align-items:center;justify-content:center;">×</button>
        </div>
        <div id="cpd-modal-body"></div>
        <input type="hidden" id="cpd-modal-type">
        <div class="btn-row">
          <button id="cpd-modal-save" type="button" class="btn btn--primary">Save</button>
          <button id="cpd-modal-cancel" type="button" class="btn btn--secondary">Cancel</button>
        </div>
      </div>
    </div>
  `;

  _renderCPDTab('delivered');

  document.querySelectorAll('[data-cpd-tab]').forEach(btn=>{
    btn.addEventListener('click',()=>{
      document.querySelectorAll('[data-cpd-tab]').forEach(b=>{
        const active=b.dataset.cpdTab===btn.dataset.cpdTab;
        b.setAttribute('aria-selected',active?'true':'false');
        b.style.borderBottomColor=active?'var(--color-teal)':'transparent';
        b.style.color=active?'var(--color-teal)':'var(--color-muted)';
        b.style.fontWeight=active?'bold':'normal';
      });
      _renderCPDTab(btn.dataset.cpdTab);
    });
  });

  document.getElementById('cpd-modal-close')?.addEventListener('click',()=>document.getElementById('cpd-modal').style.display='none');
  document.getElementById('cpd-modal-cancel')?.addEventListener('click',()=>document.getElementById('cpd-modal').style.display='none');
  document.getElementById('cpd-modal')?.addEventListener('click',e=>{if(e.target===document.getElementById('cpd-modal'))document.getElementById('cpd-modal').style.display='none';});
  document.getElementById('cpd-modal-save')?.addEventListener('click',_saveCPDEntry);
}

function _renderCPDTab(tab) {
  const panel = document.getElementById('cpd-panel');
  if (!panel) return;
  const cpd = window.DPC_DATA.cpd || {};

  if (tab==='my-cpd') {
    const entries=(cpd.entries||[]).slice().reverse();
    panel.innerHTML=`
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:var(--space-lg);">
        <h2 style="font-size:var(--text-lg);font-weight:bold;color:var(--color-navy);">My CPD log</h2>
        <button id="cpd-add-my" type="button" class="btn btn--primary btn--sm">+ Add CPD entry</button>
      </div>
      ${entries.length===0
        ? '<p style="color:var(--color-muted);">No CPD entries yet.</p>'
        : entries.map(e=>`
          <div style="padding:var(--space-md);border:1px solid var(--color-border);border-radius:var(--radius-md);margin-bottom:var(--space-sm);">
            <div style="display:flex;align-items:center;gap:var(--space-sm);margin-bottom:var(--space-xs);flex-wrap:wrap;">
              <span style="font-size:var(--text-xs);font-weight:bold;background:var(--color-teal-lt);color:var(--color-teal);padding:1px 8px;border-radius:999px;">${_cpdEsc(_cpdTypeLabel(e.type))}</span>
              <span style="font-size:var(--text-xs);color:var(--color-muted);">${_cpdFmtDate(e.date)}</span>
              ${e.confidenceRating?`<span style="font-size:var(--text-xs);color:var(--color-amber);">★ ${e.confidenceRating}/5</span>`:''}
            </div>
            <p style="font-size:var(--text-base);font-weight:bold;color:var(--color-navy);">${_cpdEsc(e.title||'')}</p>
            ${_cpdFocusTitle(e.linkedFocusId)?`<p style="font-size:var(--text-xs);color:var(--color-muted);margin-top:2px;">Focus: ${_cpdEsc(_cpdFocusTitle(e.linkedFocusId))}</p>`:''}
            ${e.summary?`<p style="font-size:var(--text-sm);color:var(--color-slate);margin-top:4px;white-space:pre-line;"><strong>Summary:</strong> ${_cpdEsc(e.summary)}</p>`:''}
            ${e.notes?`<p style="font-size:var(--text-sm);color:var(--color-slate);margin-top:4px;white-space:pre-line;">${e.summary?'<strong>How it fits my work:</strong> ':''}${_cpdEsc(e.notes)}</p>`:''}
            ${e.actionsArising?`<p style="font-size:var(--text-sm);color:var(--color-teal);margin-top:4px;white-space:pre-line;"><strong>Actions:</strong> ${_cpdEsc(e.actionsArising)}</p>`:''}
            ${_cpdSafeUrl(e.resourceUrl)?`<p style="font-size:var(--text-sm);margin-top:4px;"><a href="${_cpdEsc(_cpdSafeUrl(e.resourceUrl))}" target="_blank" rel="noopener noreferrer">Open the reading<span class="mn-sr" style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;"> ${_cpdEsc(e.title||'')} (opens in a new tab)</span></a></p>`:''}
          </div>`).join('')}
    `;
    document.getElementById('cpd-add-my')?.addEventListener('click',()=>_openCPDModal('my-cpd'));
  }

  if (tab==='planned') {
    const planned=(cpd.plannedTraining||[]).slice().reverse();
    panel.innerHTML=`
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:var(--space-lg);">
        <h2 style="font-size:var(--text-lg);font-weight:bold;color:var(--color-navy);">Planned training</h2>
        <button id="cpd-add-planned" type="button" class="btn btn--primary btn--sm">+ Add planned training</button>
      </div>
      ${planned.length===0
        ? '<p style="color:var(--color-muted);">No planned training recorded.</p>'
        : planned.map(p=>`
          <div style="padding:var(--space-md);border:1px solid var(--color-border);border-radius:var(--radius-md);margin-bottom:var(--space-sm);">
            <div style="display:flex;align-items:center;gap:var(--space-sm);margin-bottom:var(--space-xs);">
              <span style="font-size:var(--text-xs);color:var(--color-muted);">${_cpdFmtDate(p.plannedDate)}</span>
              <span style="font-size:var(--text-xs);font-weight:bold;background:${p.status==='complete'?'var(--color-green-lt)':p.status==='booked'?'var(--color-blue-lt)':'var(--color-light)'};color:${p.status==='complete'?'var(--color-green)':p.status==='booked'?'var(--color-blue)':'var(--color-muted)'};padding:1px 8px;border-radius:999px;">${_cpdEsc(p.status||'planned')}</span>
            </div>
            <p style="font-size:var(--text-base);font-weight:bold;color:var(--color-navy);">${_cpdEsc(p.title||'')}</p>
            ${p.provider?`<p style="font-size:var(--text-sm);color:var(--color-muted);">${_cpdEsc(p.provider)}</p>`:''}
          </div>`).join('')}
    `;
    document.getElementById('cpd-add-planned')?.addEventListener('click',()=>_openCPDModal('planned'));
  }

  if (tab==='delivered') {
    _renderCPDDelivered(panel);
    return;
  }
  if (tab==='delivered-old') {
    const delivered=(cpd.deliveredCPD||[]).slice().reverse();
    panel.innerHTML=`
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:var(--space-lg);">
        <h2 style="font-size:var(--text-lg);font-weight:bold;color:var(--color-navy);">CPD delivered</h2>
        <button id="cpd-add-delivered" type="button" class="btn btn--primary btn--sm">+ Log CPD delivered</button>
      </div>
      ${delivered.length===0
        ? '<p style="color:var(--color-muted);">No delivered CPD logged yet.</p>'
        : delivered.map(d=>`
          <div style="padding:var(--space-md);border:1px solid var(--color-border);border-radius:var(--radius-md);margin-bottom:var(--space-sm);">
            <div style="display:flex;align-items:center;gap:var(--space-sm);margin-bottom:var(--space-xs);flex-wrap:wrap;">
              <span style="font-size:var(--text-xs);font-weight:bold;background:var(--color-navy);color:var(--color-white);padding:1px 8px;border-radius:999px;">${_cpdEsc(d.areaCode||'')}</span>
              <span style="font-size:var(--text-xs);color:var(--color-muted);">${_cpdFmtDate(d.date)}</span>
            </div>
            <p style="font-size:var(--text-base);font-weight:bold;color:var(--color-navy);">${_cpdEsc(d.title||'')}</p>
            ${d.type==='teach-meet'?'<p style="font-size:var(--text-xs);font-weight:bold;color:var(--color-teal);">Teach Meet</p>':''}
            ${d.attendees?`<p style="font-size:var(--text-sm);color:var(--color-muted);">${d.attendees} attendee${d.attendees!==1?'s':''}${(d.register||[]).length?`: ${_cpdEsc(d.register.map(p=>p.name+(p.areaCode?' ('+p.areaCode+')':'')).join(', '))}`:''}</p>`:''}
            ${d.satisfactionAvg?`<p style="font-size:var(--text-sm);color:var(--color-muted);">Satisfaction ${d.satisfactionAvg} of 5${d.feedbackCount?` from ${d.feedbackCount} response${d.feedbackCount!==1?'s':''}`:''}</p>`:''}
            ${d.notes?`<p style="font-size:var(--text-sm);color:var(--color-slate);margin-top:4px;">${_cpdEsc(d.notes)}</p>`:''}
          </div>`).join('')}
    `;
    document.getElementById('cpd-add-delivered')?.addEventListener('click',()=>_openCPDModal('delivered'));
  }
}

function _openCPDModal(type) {
  const modal   = document.getElementById('cpd-modal');
  const titleEl = document.getElementById('cpd-modal-title');
  const body    = document.getElementById('cpd-modal-body');
  document.getElementById('cpd-modal-type').value=type;

  if (type==='my-cpd') {
    titleEl.textContent='Add CPD entry';
    body.innerHTML=`
      <div class="form-group"><label class="form-label" for="cpd-title">Title</label><input class="form-input" type="text" id="cpd-title" required></div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:var(--space-md);">
        <div class="form-group"><label class="form-label" for="cpd-date">Date</label><input class="form-input" type="date" id="cpd-date" value="${todayISO()}"></div>
        <div class="form-group"><label class="form-label form-label--optional" for="cpd-type-sel">Type</label>
          <select class="form-select" id="cpd-type-sel">
            <option value="conference">Conference</option><option value="course">Course</option>
            <option value="reading">Reading / research</option><option value="network">Professional network</option>
            <option value="observation">Observation</option><option value="other">Other</option>
          </select>
        </div>
      </div>
      <div class="form-group"><label class="form-label form-label--optional" for="cpd-notes">Notes / reflections</label><textarea class="form-textarea" id="cpd-notes" rows="3"></textarea></div>
      <div class="form-group"><label class="form-label form-label--optional" for="cpd-actions">Actions arising</label><input class="form-input" type="text" id="cpd-actions" placeholder="What will you do differently?"></div>
      <div class="form-group"><label class="form-label form-label--optional">Post-CPD confidence (1–5)</label>
        <div style="display:flex;gap:var(--space-sm);">${[1,2,3,4,5].map(n=>`<label style="display:flex;flex-direction:column;align-items:center;gap:4px;cursor:pointer;"><input type="radio" name="cpd-conf" value="${n}" style="accent-color:var(--color-teal);"><span style="font-size:var(--text-xs);color:var(--color-muted);">${n}</span></label>`).join('')}</div>
      </div>`;
  } else if (type==='planned') {
    titleEl.textContent='Add planned training';
    body.innerHTML=`
      <div class="form-group"><label class="form-label" for="cpd-title">Title</label><input class="form-input" type="text" id="cpd-title" required></div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:var(--space-md);">
        <div class="form-group"><label class="form-label" for="cpd-date">Planned date</label><input class="form-input" type="date" id="cpd-date"></div>
        <div class="form-group"><label class="form-label form-label--optional" for="cpd-status-sel">Status</label>
          <select class="form-select" id="cpd-status-sel">
            <option value="planned">Planned</option><option value="booked">Booked</option><option value="complete">Complete</option>
          </select>
        </div>
      </div>
      <div class="form-group"><label class="form-label form-label--optional" for="cpd-provider">Provider</label><input class="form-input" type="text" id="cpd-provider" placeholder="e.g. ETF, Jisc, LinkedIn Learning"></div>`;
  } else {
    titleEl.textContent='Log CPD delivered';
    body.innerHTML=`
      <div class="form-group"><label class="form-label" for="cpd-title">Title / topic</label><input class="form-input" type="text" id="cpd-title" required></div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:var(--space-md);">
        <div class="form-group"><label class="form-label" for="cpd-date">Date</label><input class="form-input" type="date" id="cpd-date" value="${todayISO()}"></div>
        <div class="form-group"><label class="form-label form-label--optional" for="cpd-area-del">Area</label>
          <select class="form-select" id="cpd-area-del"><option value="">— Select —</option>${(_getAreas()||[]).map(a=>`<option value="${a.areaCode}">${a.areaCode} — ${a.areaName}</option>`).join('')}</select>
        </div>
      </div>
      <div class="form-group"><label style="display:flex;gap:8px;align-items:center;font-size:var(--text-sm);"><input type="checkbox" id="cpd-teachmeet"> This was a Teach Meet</label></div>
      <div class="form-group"><label class="form-label form-label--optional" for="cpd-register">Who attended</label>
        <p id="cpd-register-hint" class="form-hint" style="font-size:var(--text-xs);color:var(--color-muted);margin-bottom:4px;">One person per line: name, then area code. For example: Jo Smith, HAC</p>
        <textarea class="form-textarea" id="cpd-register" rows="4" aria-describedby="cpd-register-hint"></textarea></div>
      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:var(--space-md);">
        <div class="form-group"><label class="form-label form-label--optional" for="cpd-attendees">Number of attendees</label><input class="form-input" type="number" id="cpd-attendees" min="1" aria-describedby="cpd-attendees-hint"><p id="cpd-attendees-hint" style="font-size:var(--text-xs);color:var(--color-muted);">Leave blank to count the names above</p></div>
        <div class="form-group"><label class="form-label form-label--optional" for="cpd-satisfaction">Average satisfaction (1 to 5)</label><input class="form-input" type="number" id="cpd-satisfaction" min="1" max="5" step="0.1"></div>
        <div class="form-group"><label class="form-label form-label--optional" for="cpd-feedback-n">Feedback responses</label><input class="form-input" type="number" id="cpd-feedback-n" min="0"></div>
      </div>
      <div class="form-group"><label class="form-label form-label--optional" for="cpd-notes">Notes</label><textarea class="form-textarea" id="cpd-notes" rows="2"></textarea></div>`;
  }

  modal.style.display='flex';
  document.getElementById('cpd-title')?.focus();
}

function _saveCPDEntry() {
  const type  = document.getElementById('cpd-modal-type').value;
  const title = document.getElementById('cpd-title')?.value.trim();
  if (!title) return;

  if (!window.DPC_DATA.cpd) window.DPC_DATA.cpd={entries:[],plannedTraining:[],deliveredCPD:[]};
  const cpd = window.DPC_DATA.cpd;
  if (!cpd.entries) cpd.entries=[];
  if (!cpd.plannedTraining) cpd.plannedTraining=[];
  if (!cpd.deliveredCPD) cpd.deliveredCPD=[];

  if (type==='my-cpd') {
    const confRadio=document.querySelector('input[name="cpd-conf"]:checked');
    cpd.entries.push({id:generateId(),title,date:document.getElementById('cpd-date')?.value||todayISO(),type:document.getElementById('cpd-type-sel')?.value||'other',notes:document.getElementById('cpd-notes')?.value.trim()||'',actionsArising:document.getElementById('cpd-actions')?.value.trim()||'',confidenceRating:confRadio?parseInt(confRadio.value):null});
  } else if (type==='planned') {
    if(!cpd.plannedTraining) cpd.plannedTraining=[];
    cpd.plannedTraining.push({id:generateId(),title,plannedDate:document.getElementById('cpd-date')?.value||'',provider:document.getElementById('cpd-provider')?.value.trim()||'',status:document.getElementById('cpd-status-sel')?.value||'planned'});
  } else {
    if(!cpd.deliveredCPD) cpd.deliveredCPD=[];
    // Register (Session RAG-2): "Name, AREA" per line, so Teach Meet
    // attendance can be counted by area in the Milestone Impact Report.
    const register=(document.getElementById('cpd-register')?.value||'').split('\n').map(l=>l.trim()).filter(Boolean).map(l=>{
      const parts=l.split(',').map(x=>x.trim());
      const code=parts.length>1?parts[parts.length-1].toUpperCase():'';
      return {name:parts.length>1?parts.slice(0,-1).join(', '):parts[0],areaCode:/^[A-Z]{2,4}$/.test(code)?code:''};
    });
    const sat=parseFloat(document.getElementById('cpd-satisfaction')?.value);
    cpd.deliveredCPD.push({id:generateId(),title,date:document.getElementById('cpd-date')?.value||todayISO(),areaCode:document.getElementById('cpd-area-del')?.value||'',
      type:document.getElementById('cpd-teachmeet')?.checked?'teach-meet':'cpd',
      register,
      attendees:parseInt(document.getElementById('cpd-attendees')?.value)||(register.length||null),
      satisfactionAvg:(sat>=1&&sat<=5)?sat:null,
      feedbackCount:parseInt(document.getElementById('cpd-feedback-n')?.value)||null,
      notes:document.getElementById('cpd-notes')?.value.trim()||''});
  }

  window.DPC_DATA.cpd=cpd;
  if (typeof saveCPDData==='function') saveCPDData();
  document.getElementById('cpd-modal').style.display='none';
  _renderCPDTab(type);
  if(typeof UI!=='undefined') UI.showToast('success','CPD entry saved.');
}

// ── CPD I have delivered (30/11/26) ───────────────────────────
// One list from both places training is recorded: CPD Delivered entries
// (this page) and cpd-delivered / Teach Meet activity logged through Quick
// Capture, meeting notes or the Claude inbox. Grouped by term, newest
// first. Where no number of people was recorded you can add it here; it
// saves onto the record it came from.
function _cpdTermOf(iso) {
  const d = new Date(String(iso || '').slice(0, 10) + 'T12:00:00'); if (isNaN(d)) return 'Undated';
  const y = d.getFullYear(), m = d.getMonth() + 1;
  return m >= 9 ? 'Autumn term ' + y : m <= 3 ? 'Spring term ' + y : 'Summer term ' + y;
}
function _cpdAllDelivered() {
  const acts = (typeof getAllActivities === 'function' ? getAllActivities() : []).filter(a => ['cpd-delivered', 'teach-meet'].includes(a.activityType))
    .map(a => { const s = String(a.summary || ''), i = s.indexOf(':'); return { kind: 'activity', id: a.activityId, date: a.date, title: i > 0 && i < 140 ? s.slice(0, i) : s.slice(0, 120), why: i > 0 && i < 140 ? s.slice(i + 1).trim() : '', area: a.areaCode || '', attendees: a.attendees, teach: a.activityType === 'teach-meet', url: a.resourceUrl || '', focus: _cpdFocusTitle(((a.links || []).find(l => l && l.type === 'focus') || {}).id), rec: a }; });
  const del = (((window.DPC_DATA.cpd || {}).deliveredCPD) || []).map(d => ({ kind: 'delivered', id: d.id, date: d.date, title: d.title || '', why: d.notes || '', area: d.areaCode || '', attendees: d.attendees, teach: d.type === 'teach-meet', url: '', focus: '', rec: d }));
  return acts.concat(del).sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
}
function _renderCPDDelivered(panel) {
  const all = _cpdAllDelivered();
  const terms = [];
  all.forEach(x => { const t = _cpdTermOf(x.date); let g = terms.find(z => z.t === t); if (!g) terms.push(g = { t, items: [] }); g.items.push(x); });
  const num = v => (v == null || v === '') ? null : Number(v);
  panel.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:var(--space-md);flex-wrap:wrap;gap:var(--space-sm);">
      <h2 style="font-size:var(--text-lg);font-weight:bold;color:var(--color-navy);">CPD I have delivered</h2>
      <button id="cpd-add-delivered" type="button" class="btn btn--primary btn--sm">+ Log a session</button>
    </div>
    <p style="font-size:var(--text-sm);color:var(--color-slate);margin-bottom:var(--space-lg);max-width:80ch;">Every session from this page and from training logged in Quick Capture, meeting notes and the From Claude inbox. Where the number of people trained is missing, add it and press Save: it counts on the Showcase straight away.</p>
    ${terms.length === 0 ? '<p style="color:var(--color-muted);">No delivered CPD logged yet.</p>' : terms.map(g => {
      const people = g.items.reduce((s, x) => s + (num(x.attendees) || 0), 0), missing = g.items.filter(x => num(x.attendees) == null).length;
      return `<section aria-label="${_cpdEsc(g.t)}" style="margin-bottom:var(--space-xl);">
        <h3 style="font-size:var(--text-base);font-weight:bold;color:var(--color-navy);margin-bottom:var(--space-xs);">${_cpdEsc(g.t)}</h3>
        <p style="font-size:var(--text-sm);color:var(--color-slate);margin-bottom:var(--space-sm);">${g.items.length} session${g.items.length === 1 ? '' : 's'}, ${people} people trained${missing ? `. <strong style="color:#92400E;">${missing} without a number</strong>` : ''}.</p>
        ${g.items.map(x => `
          <div style="padding:var(--space-md);border:1px solid ${num(x.attendees) == null ? 'var(--color-amber)' : 'var(--color-border)'};border-radius:var(--radius-md);margin-bottom:var(--space-sm);">
            <div style="display:flex;align-items:center;gap:var(--space-sm);margin-bottom:var(--space-xs);flex-wrap:wrap;">
              ${x.area ? `<span style="font-size:var(--text-xs);font-weight:bold;background:var(--color-navy);color:var(--color-white);padding:1px 8px;border-radius:999px;">${_cpdEsc(x.area)}</span>` : '<span style="font-size:var(--text-xs);font-weight:bold;background:var(--color-light);color:var(--color-slate);border:1px solid var(--color-border);padding:1px 8px;border-radius:999px;">Cross-college</span>'}
              <span style="font-size:var(--text-xs);color:var(--color-slate);">${_cpdFmtDate(x.date)}</span>
              ${x.teach ? '<span style="font-size:var(--text-xs);font-weight:bold;color:var(--color-teal);">Teach Meet</span>' : ''}
              ${x.focus ? `<span style="font-size:var(--text-xs);color:var(--color-slate);">Focus: ${_cpdEsc(x.focus)}</span>` : ''}
            </div>
            <p style="font-size:var(--text-base);font-weight:bold;color:var(--color-navy);">${_cpdEsc(x.title)}</p>
            ${x.why ? `<p style="font-size:var(--text-sm);color:var(--color-slate);margin-top:4px;white-space:pre-line;">${_cpdEsc(x.why)}</p>` : ''}
            ${_cpdSafeUrl(x.url) ? `<p style="font-size:var(--text-sm);margin-top:4px;"><a href="${_cpdEsc(_cpdSafeUrl(x.url))}" target="_blank" rel="noopener noreferrer">Open the session materials<span style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;"> (opens in a new tab)</span></a></p>` : ''}
            <div style="display:flex;align-items:center;gap:var(--space-sm);margin-top:var(--space-sm);flex-wrap:wrap;">
              <label for="cpd-att-${_cpdEsc(x.id)}" style="font-size:var(--text-sm);font-weight:bold;color:var(--color-navy);">People trained</label>
              <input id="cpd-att-${_cpdEsc(x.id)}" class="form-input" type="number" min="0" max="9999" inputmode="numeric" value="${num(x.attendees) != null ? num(x.attendees) : ''}" style="width:110px;min-height:44px;">
              <button type="button" class="btn btn--ghost btn--sm cpd-att-save" data-kind="${x.kind}" data-id="${_cpdEsc(x.id)}" style="min-height:44px;">Save<span style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;"> people trained for ${_cpdEsc(x.title)}</span></button>
              ${num(x.attendees) == null ? '<span style="font-size:var(--text-xs);font-weight:bold;color:#92400E;">Not recorded yet</span>' : ''}
            </div>
          </div>`).join('')}
      </section>`; }).join('')}
    <div id="cpd-att-live" role="status" aria-live="polite" style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);"></div>`;
  document.getElementById('cpd-add-delivered')?.addEventListener('click', () => _openCPDModal('delivered'));
  panel.querySelectorAll('.cpd-att-save').forEach(b => b.addEventListener('click', () => {
    const inp = document.getElementById('cpd-att-' + b.dataset.id);
    const v = inp.value.trim() === '' ? null : Math.max(0, parseInt(inp.value, 10));
    if (v != null && isNaN(v)) { inp.focus(); return; }
    _cpdSetAttendance(b.dataset.kind, b.dataset.id, v);
    const live = document.getElementById('cpd-att-live'); if (live) live.textContent = v == null ? 'Number cleared.' : `Saved: ${v} people trained.`;
    if (typeof UI !== 'undefined' && UI.showToast) UI.showToast('success', v == null ? 'Number cleared.' : `Saved: ${v} people trained.`);
  }));
}
// Writes the number onto the record it came from and marks that file to save.
function _cpdSetAttendance(kind, id, n) {
  if (kind === 'delivered') {
    const d = (((window.DPC_DATA.cpd || {}).deliveredCPD) || []).find(x => x.id === id);
    if (!d) return;
    d.attendees = n; if (typeof _dirty !== 'undefined') _dirty.add('data-cpd.json');
  } else {
    let hit = null;
    ((window.DPC_DATA.areas && window.DPC_DATA.areas.areas) || []).forEach(a => (a.activityLog || []).forEach(x => { if (x.activityId === id) { hit = x; if (typeof _dirty !== 'undefined') _dirty.add('data-areas.json'); } }));
    if (!hit) { hit = (((window.DPC_DATA.activities || {}).activities) || []).find(x => x.activityId === id); if (hit && typeof _dirty !== 'undefined') _dirty.add('data-activities.json'); }
    if (!hit) return;
    if (n == null) delete hit.attendees; else hit.attendees = n;
  }
  if (typeof _writeLocalSnapshot === 'function') _writeLocalSnapshot();
}

function _cpdTypeLabel(t){return({conference:'Conference',course:'Course',reading:'Reading / research',network:'Professional network',observation:'Observation',other:'Other'})[t]||t||'CPD';}
function _cpdSafeUrl(u){return /^https?:\/\/[^\s<>"]+$/i.test(String(u||'').trim())?String(u).trim():'';}
function _cpdFocusTitle(id){if(!id)return'';const D=window.DPC_DATA||{};const list=(D.focus&&(D.focus.focuses||D.focus.items))||(D.currentFocus&&(D.currentFocus.focuses||D.currentFocus.items))||[];const f=(Array.isArray(list)?list:[]).find(x=>x&&(x.focusId===id||x.id===id));return f?(f.title||''):'';}
function _cpdFmtDate(iso){if(!iso)return'';try{return new Date(iso.split('T')[0]+'T12:00:00').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'});}catch{return iso;}}
function _cpdEsc(str){if(!str)return'';return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}
