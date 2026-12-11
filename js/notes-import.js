/* ================================================================
   notes-import.js — DPC Hub
   Notes import format v1 (October 2026).
   v1.7 · 11/12/26 · "## Update:" can name its task by where it came from:
   "Task: <Ref>:<Key>" (for example claude-20261203-quality-team-meeting:A6)
   finds the action that an earlier note created, so Claude can tick off
   or move on work it wrote in, without knowing the Hub's own task ID.
   v1.6 · 10/12/26 · Evidence "Type: devobs" saves an Instructional
   Coaching session (shows in Instructional Coaching, the area log and
   the Home coaching count), for coaching written up by Claude.
   v1.5 · 01/12/26 · new block: "## Plan:" carries a DA&I Area Action
   Plan (the same fields as the Heads of Area form) into the area's
   plans tab, so a plan written up by Claude is approved like any note.
   v1.4 · 30/11/26 · new blocks: "## Focus:" creates or updates a Current
   Focus (What, Why, How, Who, Impact, Resources), "## Milestone:" adds
   to a focus action plan, and "Tags:" sets framework tags on any block.
   Blocks can name a focus created in the same notes, by its title.
   Without Tags, framework-tags.js suggests them (browser only).

   One text format carries meeting notes into the Hub, whichever way
   they were captured:
     - typed into the Meeting notes page (meetingnotes.js turns the
       form into this text), or
     - written on the printed two-page template and turned into this
       text by Copilot in the college tenant.

   niParse(text, ctx)  reads the text and checks it against live lists
                       (areas, focuses, loops). Errors block Apply;
                       warnings leave the item unticked for review.
   niBuild(parsed, ctx) turns parsed items into Hub entity drafts.
                       Nothing is saved here; meetingnotes.js applies.

   Privacy: no sanitisation exists elsewhere in the Hub, so this file
   flags anything that looks like a full name or learner data and
   leaves that item unticked.

   Every entity carries importId (<ref>:<key>) so importing the same
   notes twice updates rather than duplicates.

   Also runs under Node (module.exports) for testing.
   ================================================================ */
(function (root) {
  'use strict';

  var NI_HEADER = 'DPC HUB NOTES IMPORT · format v1';
  var NI_HEADER_RE = /^DPC HUB NOTES IMPORT\s*\S?\s*format v1$/i;
  var NI_KINDS = {
    meeting:  { prefix: 'M', required: ['Key', 'Date'] },
    action:   { prefix: 'A', required: ['Key'] },
    note:     { prefix: 'N', required: ['Key', 'Text'] },
    evidence: { prefix: 'E', required: ['Key', 'Type', 'Summary'] },
    date:     { prefix: 'D', required: ['Key', 'Date'] },
    // Changes to a task already in the Hub, by its Hub ID (Task:).
    update:   { prefix: 'U', required: ['Key', 'Task'] },
    // November 2026: an entry for Graeme's own CPD log (CPD > My CPD).
    cpd:      { prefix: 'C', required: ['Key'] },
    // November 2026: a Current Focus, created or updated by title.
    focus:    { prefix: 'F', required: ['Key', 'What'] },
    // November 2026: a milestone in a focus action plan.
    milestone:{ prefix: 'P', required: ['Key', 'Focus'] },
    // December 2026: a DA&I Area Action Plan for one area.
    plan:     { prefix: 'L', required: ['Key', 'Area'] }
  };
  // Area Action Plan fields (plan blocks only). The four actions match
  // DAI_PLAN_ACTIONS in dai-plans.js; M1 to M3 are the milestones.
  var NI_PLAN_ACTS = [['Checker', 'checker'], ['Reader', 'immersive'], ['P1', 'p1'], ['P2', 'p2']];
  var NI_PLAN_FIELDS = ['Hoa', 'Lead', 'Position', 'Strengths', 'Gaps', 'Next', 'Team', 'Fixed', 'Blockers', 'Support', 'Qip', 'P1Name', 'P2Name']
    .concat([].concat.apply([], NI_PLAN_ACTS.map(function (a) { return [a[0] + 'Now', a[0] + 'Do', a[0] + 'Know']; })))
    .concat([].concat.apply([], [1, 2, 3].map(function (n) { return ['M' + n + 'When', 'M' + n + 'True', 'M' + n + 'Evidence']; })));
  var NI_FIELDS = ['Key','Date','Due','Time','Type','With','Owner','Area','Focus','Loop',
    'Meeting','Project','Status','Kind','Repeats','Movement','Attended','Task','Do','Check','Link','Notes','Detail','Text','Summary','Steps',
    'Tags','What','Why','How','Who','Impact','Resources','Criteria'].concat(NI_PLAN_FIELDS);
  var NI_LONG = ['Notes','Text','Summary','Detail','Steps','What','Why','How','Who','Impact','Resources','Criteria']
    .concat(NI_PLAN_FIELDS.filter(function (f) { return ['Hoa', 'Lead', 'Qip', 'P1Name', 'P2Name'].indexOf(f) < 0 && !/When$/.test(f); }));
  // Fields that only mean something in one kind of block. Elsewhere a
  // line such as "Why: ..." stays part of the text it is in.
  var NI_ONLY = { What: 'focus', Why: 'focus', How: 'focus', Who: 'focus', Impact: 'focus', Resources: 'focus', Criteria: 'milestone' };
  NI_PLAN_FIELDS.forEach(function (f) { NI_ONLY[f] = 'plan'; });
  var NI_FOCUS_TYPES = ['theme','area','person','action'];
  var NI_FOCUS_STATUS = ['active','paused','complete'];
  var NI_MS_STATES = { 'not started': 'not-started', 'not-started': 'not-started', 'in progress': 'in-progress', 'in-progress': 'in-progress',
    'at risk': 'at-risk', 'at-risk': 'at-risk', 'complete': 'complete', 'dropped': 'dropped' };
  var NI_MEETING_TYPES = (typeof MEETING_TYPE !== 'undefined')
    ? Object.keys(MEETING_TYPE).map(function (k) { return MEETING_TYPE[k]; })
    : ['quality-team','digital-lead','hoa','digital-projects-team','ap-joe','ap-neil','vp-ben','external-partner','other-staff'];
  var NI_EVIDENCE_TYPES = ['coaching','devobs','cpd-delivered','teach-meet','meeting','hoa-meeting','digital-lead-meeting',
    'learning-walk','resource-created','communication','referral','securing-improvement'];
  var NI_MOVEMENTS = ['opens','progresses','closes','none'];
  var NI_DATE_KINDS = ['deadline','meeting','work-block'];
  var NI_STATUS = ['upcoming','in-progress','complete'];
  var NI_CPD_TYPES = ['conference','course','reading','network','observation','other'];

  // Pairs of capitalised words that are not names.
  var NI_NAME_ALLOW = ['Read Aloud','Read Write','Open Clinics','Learning Without','Without Barriers',
    'Foundation For','For Excellence','Excellence Model','Early Years','Heads And','Area Managers',
    'Deputy Principal','Assistive Technology','Share Point','Sharepoint Site','Cognitive Overload',
    'New Staff','Curriculum Review','Curriculum Reviews','Action Plan','Area Action','Learning Walk',
    'Learning Walks','Task Force','Quality Hub','Digital Development','Digital Lead','Digital Leads',
    'Current Focus','Health Check','Health Checks','Teach Meet','Microsoft Teams','Google Classroom',
    'Immersive Reader','Exam Access','Access Arrangements','Line Focus','Screen Mask',
    'Accessibility Checker','Digital Accessibility','Winter Gardens','Learning Technology','Open Clinics','Experiential Learning',
    'Cognitive Overload','Text Scrambling','Vision Simulation','Persona Spectrum','Reading Order','Colour Contrast',
    'Online Video','Scan To','Turn In','Add Work','Student View',
    // December 2026: ISO and Essential Skills coaching terms.
    'Essential Skills','Adult Essential','Deputy Head','Teams Assignments','Work Review','Work Reviews','Student Id','Master Slides',
    // November 2026: titles of published CPD reading.
    'Generative Activity','Learning Strategies','Cognitive Load','Load Theory','American Educator','Principles Of Instruction',
    'Education Endowment','Endowment Foundation','Worked Examples','Retrieval Practice',
    'Cambridge University','University Press','Power Apps','Power App','Learning Studio','Resource Finder','Department Of','Digital Inclusion','Digital Foundations','Digital Innovation',
    // 30/11/26: framework and publication names used in focuses.
    'Case Studies','Case Study','Careers Impact','Impact Report','Future Skills','Skills Framework','Skills England','Jisc Discovery','Discovery Tool',
    'Skills Assessment','Digital Skills','National Curriculum','Ofsted Achievement','Achievement Area','Social Action','Brighter Futures','Creating Brighter',
    'Further Education','Inspection Toolkit','Learning Pyramid','Digital Learning',
    // 01/12/26: course and subject names in area action plans.
    'Social Sciences','Applied Statistics','Project Management','Website Development','Professional Development','Internet Of','Packet Tracer','Live Captions',
    'Inclusion Day','Accessibility Confidence','Confidence Check','Super Six','Accessibility And'];

  function _isNone(v) { return v == null || /^\s*(none|n\/a|-)?\s*$/i.test(String(v)); }

  // November 2026: a web link to the resource an item is about (a deck,
  // a guide, a SharePoint page). Only https and http links are kept, so a
  // pasted link can never run code when it is opened from the Hub.
  function _link(v) {
    if (_isNone(v)) return null;
    var s = String(v).trim().replace(/^<|>$/g, '');
    return /^https?:\/\/[^\s<>"]+$/i.test(s) ? s : undefined;
  }

  function _parseDate(v) {
    if (_isNone(v)) return null;
    var s = String(v).trim(), m;
    if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/))) return _validYMD(+m[1], +m[2], +m[3]);
    if ((m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/))) return _validYMD(+m[3], +m[2], +m[1]);
    return undefined; // present but invalid
  }
  function _validYMD(y, mo, d) {
    var dt = new Date(Date.UTC(y, mo - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return undefined;
    return y + '-' + String(mo).padStart(2, '0') + '-' + String(d).padStart(2, '0');
  }
  function _parseTime(v) {
    if (_isNone(v)) return { start: null, end: null };
    var m = String(v).replace(/\s/g, '').match(/^(\d{1,2})[:.](\d{2})(?:-(\d{1,2})[:.](\d{2}))?$/);
    if (!m) return undefined;
    var p = function (h, mi) { return String(h).padStart(2, '0') + ':' + mi; };
    return { start: p(m[1], m[2]), end: m[3] ? p(m[3], m[4]) : null };
  }
  // Small stable hash, so a Copilot reply without a Ref still gets a
  // repeatable import ID.
  function _hash(s) {
    var h = 5381;
    for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
  }

  // Strip Copilot wrappers: chatter, code fences, bold markers, quote marks.
  function _clean(text) {
    var all = String(text || '').replace(/\r\n?/g, '\n').split('\n');
    var f1 = all.findIndex(function (l) { return /^\s*```/.test(l); });
    if (f1 >= 0) {
      var f2 = all.findIndex(function (l, k) { return k > f1 && /^\s*```/.test(l); });
      all = all.slice(f1 + 1, f2 > f1 ? f2 : all.length);
    }
    return all.map(function (l) { return l.replace(/\u00a0/g, ' ').replace(/\*\*/g, '').replace(/^\s*>\s?/, '').replace(/\s+$/, ''); });
  }

  /* ctx: { areas: ['QUA', ...], areaNames: ['Quality & Standards', ...],
   *        focuses: { F1: {id, title} }, loops: { L1: {id, title} } } */
  // A task named by its Hub ID, or by the note it came from: "<Ref>:<Key>".
  function _taskRef(v, ctx) {
    var t = String(v || '').trim();
    if (!t) return null;
    if (ctx.taskIds && ctx.taskIds[t]) return t;
    if (ctx.taskByImport && ctx.taskByImport[t.toLowerCase()]) return ctx.taskByImport[t.toLowerCase()];
    return null;
  }

  function niParse(text, ctx) {
    ctx = ctx || {};
    var lines = _clean(text);
    var out = { header: {}, items: [], checks: [], checkLinks: [], errors: [], warnings: [] };
    var i = 0;
    // November 2026: Word and Copilot can change the dot in the header
    // or its case, so match the words rather than the exact characters.
    while (i < lines.length && !NI_HEADER_RE.test(lines[i].trim())) i++;
    if (i >= lines.length) {
      out.errors.push({ line: 1, msg: 'The first line "' + NI_HEADER + '" was not found. Paste the whole reply from Copilot.' });
      return out;
    }
    if (lines.slice(0, i).some(function (l) { return l.trim(); })) out.warnings.push({ line: 1, msg: 'Text before the header was ignored.' });
    i++;
    var cur = null, inCheck = false, longKey = null;

    for (; i < lines.length; i++) {
      var ln = i + 1, t = lines[i].trim(), m;
      if (/^##\s*check\s*$/i.test(t)) { cur = null; inCheck = true; longKey = null; continue; }
      if ((m = t.match(/^##\s*([A-Za-z]+)\s*:\s*(.+)$/))) {
        inCheck = false; longKey = null;
        var kind = m[1].toLowerCase();
        if (!NI_KINDS[kind]) { out.errors.push({ line: ln, msg: 'Unknown block "' + m[1] + '".' }); cur = null; continue; }
        cur = { kind: kind, title: m[2].trim(), line: ln, f: {} };
        out.items.push(cur);
        continue;
      }
      if (inCheck) { if ((m = t.match(/^[-*•]\s*(.+)$/))) out.checks.push(m[1].trim()); continue; }

      if (!cur) {
        if ((m = t.match(/^(Source|Captured|Ref)\s*:\s*(.*)$/i))) out.header[m[1].toLowerCase()] = m[2].trim();
        else if (t) out.warnings.push({ line: ln, msg: 'Text outside any block ignored.' });
        continue;
      }
      var fm = t.match(/^([A-Za-z][A-Za-z0-9]*)\s*:\s*(.*)$/);
      var fieldName = fm && NI_FIELDS.filter(function (f) { return f.toLowerCase() === fm[1].toLowerCase(); })[0];
      if (fieldName && NI_ONLY[fieldName] && NI_ONLY[fieldName] !== cur.kind) fieldName = null;
      // Inside a long text field, "Date: moved" is text unless that
      // field has not been set yet in this block.
      if (fieldName && !(longKey && cur.f[fieldName] !== undefined)) {
        longKey = NI_LONG.indexOf(fieldName) >= 0 ? fieldName : null;
        cur.f[fieldName] = fm[2].trim();
        continue;
      }
      if (longKey) { cur.f[longKey] = (cur.f[longKey] ? cur.f[longKey] + '\n' : '') + t; continue; }
      if (t) out.warnings.push({ line: ln, msg: 'Line not understood in ' + cur.kind + ' block, ignored: "' + t.slice(0, 40) + '".' });
    }

    out.items.forEach(function (it) { NI_LONG.forEach(function (k) { if (it.f[k] != null) it.f[k] = it.f[k].replace(/\s+$/, ''); }); });

    var captured = _parseDate(out.header.captured);
    if (!captured) out.errors.push({ line: 2, msg: 'Captured date missing or invalid.' });
    out.header.capturedDate = captured || null;
    // Ref makes import IDs unique per set of notes. The Hub form always
    // sets one; for Copilot replies it is derived from the content.
    var firstTitle = out.items.length ? out.items[0].title : '';
    out.header.ref = (out.header.ref || '').replace(/[^A-Za-z0-9_-]/g, '') ||
      ((captured || 'undated') + '-' + _hash(firstTitle + '|' + (out.header.source || '')));

    // Focuses written in these notes, so other blocks can name them.
    out.newFocuses = {};
    out.items.forEach(function (it) { if (it.kind === 'focus' && it.f.Key) out.newFocuses['+' + it.f.Key.toUpperCase()] = { title: it.title, key: it.f.Key.toUpperCase() }; });
    _validate(out, ctx);
    _linkChecks(out);
    return out;
  }

  // Copilot often asks questions in the Check section without flagging
  // the blocks they relate to. Match each question to blocks by [keys]
  // or quoted phrases, and untick those blocks.
  function _linkChecks(out) {
    out.checks.forEach(function (q) {
      var terms = [], m, re = /[“"']([^”"']{2,40})[”"']/g;
      while ((m = re.exec(q))) terms.push(m[1].replace(/[.\s]+$/, '').toLowerCase());
      var keys = (q.match(/\b[AMNEDUCFPLamneducfpl]\d{1,2}\b/g) || []).map(function (k) { return k.toUpperCase(); });
      var hits = out.items.filter(function (it) {
        if (keys.indexOf((it.f.Key || '').toUpperCase()) >= 0) return true;
        var hay = (it.title + ' ' + Object.keys(it.f).map(function (k) { return it.f[k]; }).join(' '))
          .toLowerCase().replace(/[^a-z0-9& ]+/g, ' ').replace(/\s+/g, ' ');
        return terms.some(function (t) {
          var phrase = t.replace(/[^a-z0-9& ]+/g, ' ').replace(/\s+/g, ' ').trim();
          if (phrase.length < 3) return false;
          return new RegExp('(^|[^a-z0-9])' + phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '([^a-z0-9]|$)').test(hay);
        });
      });
      hits.forEach(function (it) {
        // November 2026: a question about a meeting (its date, who was
        // there) left the meeting itself unticked, so it was never saved
        // while its actions were. Meetings now stay ticked with the
        // question shown; they can be edited after saving.
        if (it.kind === 'meeting') { out.warnings.push({ line: it.line, key: it.f.Key, msg: 'Check after saving: ' + q, keep: true }); return; }
        if (!it.untick) out.warnings.push({ line: it.line, key: it.f.Key, msg: 'Linked to a check question: ' + q });
        it.untick = true;
      });
      out.checkLinks.push({ question: q, keys: hits.map(function (it) { return it.f.Key; }) });
    });
  }

  function _validate(out, ctx) {
    var keys = {}, meetingKeys = {};
    var areas = (ctx.areas || []).map(function (a) { return String(a).toUpperCase(); });
    var areaNames = ctx.areaNames || [];
    out.items.forEach(function (it) { if (it.kind === 'meeting' && it.f.Key) meetingKeys[it.f.Key.toUpperCase()] = true; });

    out.items.forEach(function (it) {
      var spec = NI_KINDS[it.kind], f = it.f;
      var e = function (msg) { out.errors.push({ line: it.line, key: f.Key, msg: msg }); };
      var w = function (msg) { out.warnings.push({ line: it.line, key: f.Key, msg: msg }); it.untick = true; };
      var before = out.errors.length;

      spec.required.forEach(function (r) { if (_isNone(f[r])) e(_kindLabel(it.kind) + ' "' + it.title + '" needs ' + r + '.'); });
      if (f.Key) {
        var K = f.Key.toUpperCase();
        if (K[0] !== spec.prefix) e('Key ' + f.Key + ' should start with ' + spec.prefix + '.');
        if (keys[K]) e('Duplicate key ' + f.Key + '.');
        keys[K] = true;
      }
      ['Date', 'Due', 'Do'].forEach(function (d) { if (f[d] != null && _parseDate(f[d]) === undefined) e(d + ' "' + f[d] + '" is not a real date.'); });
      if (f.Time != null && _parseTime(f.Time) === undefined) e('Time "' + f.Time + '" not understood. Use HH:MM or HH:MM-HH:MM.');
      if (!_isNone(f.Area) && areas.length && areas.indexOf(f.Area.toUpperCase()) < 0) e('Area "' + f.Area + '" is not a live area code.');
      if (it.kind === 'focus') {
        if (!_isNone(f.Focus)) e('Focus "' + it.title + '" has a Focus field. A focus block is the focus itself.');
        if (!_isNone(f.Type) && NI_FOCUS_TYPES.indexOf(f.Type.toLowerCase()) < 0) e('Focus type "' + f.Type + '" not recognised. Use ' + NI_FOCUS_TYPES.join(', ') + '.');
        if (!_isNone(f.Status) && NI_FOCUS_STATUS.indexOf(f.Status.toLowerCase()) < 0) e('Focus status "' + f.Status + '" not recognised. Use ' + NI_FOCUS_STATUS.join(', ') + '.');
        _resources(f.Resources).forEach(function (r) { if (!r.url) e('Resource "' + r.title + '" needs a web address after a | sign.'); });
        var same = _focusByTitle(it.title, ctx, true);
        if (same) it.updatesFocus = same;
      }
      if (it.kind === 'plan') {
        if (!NI_PLAN_FIELDS.some(function (k) { return !_isNone(f[k]); })) e('Plan "' + it.title + '" has no plan fields filled in.');
      }
      if (it.kind === 'milestone' && !_isNone(f.Status) && !NI_MS_STATES[f.Status.toLowerCase()]) e('Milestone status "' + f.Status + '" not recognised. Use not started, in progress, at risk, complete or dropped.');
      if (!_isNone(f.Tags)) {
        var tl = typeof root.ftParseList === 'function' ? root.ftParseList(f.Tags) : _tagsLoose(f.Tags);
        if (tl.bad.length) e('Tag "' + tl.bad[0] + '" is not a framework tag. Use codes such as ofsted:inclusion, eie:do or pyramid:inclusion.');
      }
      if (!_isNone(f.Focus) && it.kind !== 'focus' && !(ctx.focuses || {})[f.Focus.toUpperCase()]) {
        // Claude writes notes without knowing the live F1, F2 codes, so a
        // focus can also be given by its title. A focus written in these
        // same notes is matched first.
        var byNew = _newFocusByTitle(f.Focus, out.newFocuses);
        var byTitle = byNew || _focusByTitle(f.Focus, ctx);
        if (byTitle) f.Focus = byTitle;
        else if (/^F\d+$/i.test(String(f.Focus).trim())) e('Focus "' + f.Focus + '" is not in the list.');
        else if (it.kind === 'milestone') e('Milestone "' + it.title + '" names focus "' + f.Focus + '", which is not open in the Hub or written in these notes.');
        else { w('Focus "' + f.Focus + '" was not found among open focuses, so it is left off. Link it after saving.'); f.Focus = 'none'; }
      }
      if (!_isNone(f.Loop) && !(ctx.loops || {})[f.Loop.toUpperCase()]) e('Loop "' + f.Loop + '" is not in the list.');
      if (!_isNone(f.Meeting) && !meetingKeys[f.Meeting.toUpperCase()]) e('Meeting "' + f.Meeting + '" is not a meeting key in these notes.');
      if (it.kind === 'meeting' && !_isNone(f.Type) && NI_MEETING_TYPES.indexOf(f.Type) < 0) e('Meeting type "' + f.Type + '" not recognised.');
      if (it.kind === 'evidence' && !_isNone(f.Type) && NI_EVIDENCE_TYPES.indexOf(f.Type) < 0) e('Evidence type "' + f.Type + '" not recognised.');
      if (it.kind === 'evidence' && !_isNone(f.Movement) && NI_MOVEMENTS.indexOf(f.Movement) < 0) e('Movement "' + f.Movement + '" not recognised.');
      if (!_isNone(f.Attended) && !/^\d{1,4}$/.test(String(f.Attended).trim())) e('Attended "' + f.Attended + '" should be a number of people.');
      if (_link(f.Link) === undefined) e('Link "' + String(f.Link).slice(0, 60) + '" is not a web address. It should start with https://.');
      if (it.kind === 'update' && !_isNone(f.Link)) e('Update "' + it.title + '" has a Link. Links go on actions, notes, evidence, dates and meetings.');
      if (it.kind === 'evidence' && _isNone(f.Area) && _isNone(f.Focus)) e('Evidence "' + it.title + '" needs an area or a focus. Go back to your notes and choose an area on that line, or a focus for the meeting.');
      if (it.kind === 'evidence' && !_isNone(f.Movement) && f.Movement !== 'none' && _isNone(f.Loop)) w('Movement "' + f.Movement + '" given without a loop, so it will be ignored.');
      if (it.kind === 'cpd' && !_isNone(f.Type) && NI_CPD_TYPES.indexOf(f.Type.toLowerCase()) < 0) e('CPD type "' + f.Type + '" not recognised. Use ' + NI_CPD_TYPES.join(', ') + '.');
      if (it.kind === 'date' && !_isNone(f.Kind) && NI_DATE_KINDS.indexOf(f.Kind) < 0) e('Date kind "' + f.Kind + '" not recognised.');
      if ((it.kind === 'action' || it.kind === 'update') && !_isNone(f.Status) && NI_STATUS.indexOf(f.Status) < 0) e('Status "' + f.Status + '" not recognised.');
      if (it.kind === 'update' && !_isNone(f.Task) && ctx.taskIds && !_taskRef(f.Task, ctx)) {
        if (/:[A-Za-z]\d+$/.test(String(f.Task).trim())) e('Task "' + it.title + '" (' + String(f.Task).trim() + ') is not in the Hub. Save the note it came from first, or check it was not deleted.');
        else e('Task "' + it.title + '" is not in the Hub any more. It may have been deleted.');
      }
      if (it.kind === 'update' && _isNone(f.Do) && _isNone(f.Due) && _isNone(f.Status) && _isNone(f.Steps) && _isNone(f.Detail)) e('Update "' + it.title + '" does not change anything.');

      if (!_isNone(f.Check) && /^yes/i.test(f.Check)) w('Marked for checking: ' + (f.Check.replace(/^yes\s*[-:]?\s*/i, '') || 'no reason given') + '.');
      _privacy(it, w, areaNames);
      it.errors = out.errors.length - before;
    });
  }

  // Focus title -> live code. Exact match first (ignoring case and
  // punctuation), then a single focus whose title contains the text.
  function _norm(s) { return String(s || '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim(); }
  function _focusByTitle(v, ctx, exactOnly) {
    var norm = _norm;
    var want = norm(v), codes = Object.keys(ctx.focuses || {});
    if (want.length < 3) return null;
    var exact = codes.filter(function (c) { return norm(ctx.focuses[c].title) === want; });
    if (exact.length === 1) return exact[0];
    if (exactOnly) return null;
    var part = codes.filter(function (c) { return norm(ctx.focuses[c].title).indexOf(want) >= 0; });
    return part.length === 1 ? part[0] : null;
  }

  function _newFocusByTitle(v, nf) {
    var want = _norm(v), codes = Object.keys(nf || {});
    if (want.length < 3) return null;
    var exact = codes.filter(function (c) { return _norm(nf[c].title) === want; });
    if (exact.length === 1) return exact[0];
    var part = codes.filter(function (c) { return _norm(nf[c].title).indexOf(want) >= 0; });
    return part.length === 1 ? part[0] : null;
  }
  // "Title | https://..." lines -> [{title, url}]
  function _resources(v) {
    if (_isNone(v)) return [];
    return String(v).split('\n').map(function (l) { return l.replace(/^\s*[-*•]\s*/, '').trim(); }).filter(Boolean).map(function (l) {
      var bits = l.split('|'), url = _link((bits[1] || '').trim());
      return { title: bits[0].trim(), url: url || null };
    });
  }
  function _lines(v) {
    if (_isNone(v)) return [];
    return String(v).split('\n').map(function (l) { return l.replace(/^\s*[-*•]\s*/, '').trim(); }).filter(function (l) { return l && !/^none$/i.test(l); });
  }
  // Without framework-tags.js (Node tests), accept any fw:tag shape.
  function _tagsLoose(v) {
    var ok = [], bad = [];
    String(v || '').split(/[,;\n]+/).map(function (s) { return s.trim().toLowerCase(); }).filter(Boolean)
      .forEach(function (s) { (/^(ofsted|eie|pyramid):[a-z]+$/.test(s) ? ok : bad).push(s); });
    return { ok: ok, bad: bad };
  }
  function _tags(f, text, type, inherit) {
    if (!_isNone(f.Tags)) {
      var tl = typeof root.ftParseList === 'function' ? root.ftParseList(f.Tags) : _tagsLoose(f.Tags);
      return { codes: tl.ok, source: 'set' };
    }
    if (typeof root.ftDefaultCodes === 'function') return { codes: root.ftDefaultCodes(text, { type: type, inherit: inherit }), source: 'auto' };
    return { codes: [], source: 'none' };
  }

  function _kindLabel(k) { return { meeting: 'Meeting', action: 'Action', note: 'Note', evidence: 'Evidence', date: 'Date', update: 'Update', cpd: 'CPD', focus: 'Focus', milestone: 'Milestone', plan: 'Plan' }[k] || k; }

  // "- Book the room" lines -> subtasks.
  function _steps(v, id) {
    if (_isNone(v)) return [];
    return String(v).split('\n').map(function (l) { return l.replace(/^\s*[-*•]\s*/, '').trim(); })
      .filter(function (l) { return l && !/^none$/i.test(l); })
      .map(function (t) { return { id: id(), title: t, done: false }; });
  }

  // For copies of Hub data that leave the Hub (the task list for Claude):
  // anything that looks like a full name becomes initials, emails go.
  // A run of capitalised words is checked pair by pair. A pair is left
  // alone if either word is ordinary vocabulary (NI_COMMON), the pair is
  // on the allow list, or the first word only has a capital because it
  // starts the text or a sentence.
  var NI_COMMON = ('Email Call Ask Send Book Meet Chase Prepare Share Download Upload Check Confirm Plan Write Review Update Draft ' +
    'Print Create Make Follow Finish Complete Arrange Agree Discuss Present Deliver Run Set Add Find Get Look Read Tell Remind ' +
    'Day Days Week Inclusion Accessibility Digital Learning Meeting Meetings Team Teams Quality Report Reports Audit Audits College Weston ' +
    'Campus Session Sessions Training Lead Leads Head Heads Area Areas Focus Plan Action Actions Zone Microsoft Word PowerPoint Excel ' +
    'Forms Copilot Immersive Reader Assistive Technology Health Check Hub Studio Curriculum Strategy Framework Pyramid Foundations ' +
    'Innovation Barriers Without Event Room Rooms Booking Library Resource Resources Staff Learners Learner Students Student Course ' +
    'Level Unit Toolkit Inspection Ofsted Mock Deep Dive Walk Walks Observation Coaching Task Tasks Force Taskforce Director ' +
    'Principal Assistant Vice Manager Specialist Specialists Support Centre Nightstone Knightstone Loxton South West North East ' +
    'Monday Tuesday Wednesday Thursday Friday Saturday Sunday January February March April May June July August September ' +
    'October November December Term Half Autumn Spring Summer Year New Open Evening Showcase Conference Network Group Panel ' +
    'Board Governors Policy Procedure Guide Guidance Template Workbook Handbook Survey Form Data Dashboard Overview Update ' +
    'Exam Exams Access Arrangements Profile Profiles Pupil Lesson Lessons Class Classes Teacher Teachers Tutor Tutors Lecturer ' +
    'Lecturers Assessment Assessments Feedback Induction Celebration Awards Showcase Station Stations Carousel Poster Posters ' +
    'Video Videos Slides Deck Notes Agenda Minutes Kick Off Catch Up Planning Development Professional Practice Skills Pedagogy ' +
    'Teaching Assessment Inclusive Accessible Checker Alt Text Captions Subtitles Dictate Dictation Narration Personas Persona').split(' ');
  function niInitialiseNames(text, areaNames) {
    var allow = NI_NAME_ALLOW.concat(areaNames || []).map(function (s) { return String(s).toLowerCase(); });
    var common = {}; NI_COMMON.forEach(function (w) { common[w.toLowerCase()] = true; });
    var str = String(text == null ? '' : text).replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, '[email removed]');
    return str.replace(/\b[A-Z][a-z]{2,}(?:\s+[A-Z][a-z]{2,})+\b/g, function (run, offset) {
      var words = run.split(/\s+/);
      var before = str.slice(0, offset);
      var sentenceStart = /(^|[.!?:;]\s*|\n\s*)$/.test(before);
      var out = [], i = 0;
      while (i < words.length) {
        var a = words[i], b = words[i + 1];
        var skipA = (i === 0 && sentenceStart) || common[a.toLowerCase()];
        if (b && !skipA && !common[b.toLowerCase()] &&
            !allow.some(function (x) { return x.indexOf((a + ' ' + b).toLowerCase()) >= 0; })) {
          var ini = a[0] + b[0]; i += 2;
          while (words[i] && !common[words[i].toLowerCase()]) { ini += words[i][0]; i += 1; }
          out.push(ini);
        } else { out.push(a); i += 1; }
      }
      return out.join(' ');
    });
  }

  function _privacy(it, w, areaNames) {
    var text = [it.title].concat(Object.keys(it.f).map(function (k) { return k === 'Key' ? '' : it.f[k]; })).join('\n');
    var allow = NI_NAME_ALLOW.concat(areaNames).map(function (s) { return String(s).toLowerCase(); });
    var pairs = [];
    text.split('\n').forEach(function (line) {
      var re = /(^|[^.:;!?\-\s]\s+)([A-Z][a-z]{2,}\s+[A-Z][a-z]{2,})\b/g, m;
      while ((m = re.exec(line))) {
        if (m.index === 0 && m[1] === '') continue; // first word of a line
        var pair = m[2].toLowerCase();
        if (!allow.some(function (a) { return a.indexOf(pair) >= 0; })) pairs.push(m[2]);
      }
    });
    if (pairs.length) w('Possible full name: "' + pairs[0] + '". Use initials only.');
    if (/\b(ULN|DOB|date of birth)\b/i.test(text) || /\b(learner|student)\s+[A-Z][a-z]+/.test(text)) w('Possible learner data. Remove it before applying.');
    if (/\b(EHCP|diagnos\w*|medical|safeguarding concern)\b/i.test(text)) w('Possible personal or sensitive detail. Check before applying.');
  }

  /* Returns [{ key, kind, title, dest, untick, links[], entity, loopEvidence?, note? }] */
  function niBuild(parsed, ctx) {
    var cap = parsed.header.capturedDate, ref = parsed.header.ref, ops = [], meetingIds = {};
    var id = (ctx && ctx.generateId) || (typeof generateId === 'function' ? generateId : function () { return 'id-' + Math.random().toString(16).slice(2, 10); });
    // Focuses written in these notes get their ID first, so anything that
    // names them links to the right one. A focus whose title matches an
    // open focus updates that focus rather than making a second.
    var newFocus = {};
    parsed.items.forEach(function (it) {
      if (it.kind !== 'focus') return;
      var ex = it.updatesFocus ? ctx.focuses[it.updatesFocus] : null;
      newFocus['+' + it.f.Key.toUpperCase()] = { id: ex ? ex.id : id(), title: it.title, tags: null, existingId: ex ? ex.id : null };
    });
    var focusOf = function (c) { if (_isNone(c)) return null; var u = c.toUpperCase(); return u[0] === '+' ? newFocus[u] : ctx.focuses[u]; };
    var loopOf = function (c) { return _isNone(c) ? null : ctx.loops[c.toUpperCase()]; };
    var area = function (c) { return _isNone(c) ? null : c.toUpperCase(); };
    var people = function (v) { return _isNone(v) ? [] : v.split(/[,;&]| and /).map(function (s) { return s.trim(); }).filter(Boolean); };
    var importId = function (k) { return ref + ':' + k.toUpperCase(); };

    parsed.items.forEach(function (it) { if (it.kind === 'meeting') meetingIds[it.f.Key.toUpperCase()] = id(); });

    parsed.items.forEach(function (it) {
      var f = it.f, op = { key: f.Key.toUpperCase(), kind: it.kind, title: it.title, untick: !!it.untick, links: [] };
      var tm = _parseTime(f.Time) || {};
      var meetingRef = _isNone(f.Meeting) ? null : meetingIds[f.Meeting.toUpperCase()];
      var fo = focusOf(f.Focus), lo = loopOf(f.Loop), link = _link(f.Link) || null;
      var tagText = it.title + '\n' + ['Summary','Text','Detail','Notes','What','Why','How','Who','Impact','Criteria','Steps'].map(function (k) { return f[k] || ''; }).join('\n');
      var foTags = fo ? (fo.tags || (ctx.focusTags || {})[fo.id] || []) : [];
      var tg = _tags(f, tagText, it.kind === 'evidence' ? f.Type : null, foTags);
      op.tags = tg.codes; op.tagSource = tg.source;
      if (area(f.Area)) op.links.push({ type: 'area', label: area(f.Area) });
      if (fo) op.links.push({ type: 'focus', label: fo.title });
      if (lo) op.links.push({ type: 'loop', label: lo.title });
      if (meetingRef) op.links.push({ type: 'meeting', label: f.Meeting.toUpperCase() });

      if (it.kind === 'meeting') {
        op.dest = 'Meetings';
        op.entity = { entryId: meetingIds[f.Key.toUpperCase()], entryType: 'meeting', meetingType: _isNone(f.Type) ? 'other-staff' : f.Type,
          title: it.title, date: _parseDate(f.Date), startTime: tm.start || null, endTime: tm.end || null, location: null,
          personRefs: people(f.With), areaCode: area(f.Area), linkedDocumentUrl: link, linkedDocumentLabel: link ? 'Resource' : null,
          prepNotes: null, links: [], myNotes: f.Notes || null, actions: [], notesComplete: true,
          linkedFocusId: fo ? fo.id : null, source: 'notes-import', importId: importId(f.Key) };
      } else if (it.kind === 'action') {
        op.dest = 'Tasks';
        op.entity = { entryId: id(), entryType: 'task', title: it.title, date: _parseDate(f.Due) || null,
          startTime: null, endTime: null, personRefs: people(f.Owner), areaCode: area(f.Area), projectRef: null,
          status: _isNone(f.Status) ? 'upcoming' : f.Status, notes: f.Detail || null, microTasks: _steps(f.Steps, id), isSurfaceLayerVisible: true,
          doDate: _parseDate(f.Do) || null,
          source: meetingRef ? 'meeting' : 'notes-import', sourceRef: meetingRef ? { entryId: meetingRef } : {},
          linkedFocusId: fo ? fo.id : null, linkedAfiId: lo ? lo.id : null, resourceUrl: link, importId: importId(f.Key) };
        // Work already finished when the notes were written comes in signed off.
        op.signedOff = op.entity.status === 'complete';
        if (!op.entity.date) op.note = 'No due date, so it is set to the meeting date.';
      } else if (it.kind === 'note') {
        op.dest = 'Notes';
        op.entity = { noteId: id(), createdAt: cap ? cap + 'T09:00:00.000Z' : null, text: f.Text, areaCode: area(f.Area),
          projectRef: _isNone(f.Project) ? null : f.Project, linkedMeetingId: meetingRef, personRef: people(f.With).join(', ') || null, personStaffId: null,
          departmentId: null, linkedAfiId: lo ? lo.id : null, linkedFocusId: fo ? fo.id : null, personRefs: people(f.With),
          resourceUrl: link, source: 'notes-import', importId: importId(f.Key) };
      } else if (it.kind === 'evidence') {
        op.dest = area(f.Area) ? 'Area log · ' + area(f.Area) : 'Cross-college activity';
        var links = [];
        if (fo) links.push({ type: 'focus', id: fo.id });
        op.entity = { activityId: id(), activityType: f.Type, date: _parseDate(f.Date) || cap, areaCode: area(f.Area) || '',
          staffIds: [], lraThemeIds: [], hyperThemes: [],
          summary: (f.Summary.indexOf(it.title) === 0 ? f.Summary : it.title + ': ' + f.Summary) + (people(f.With).length ? ' (with ' + people(f.With).join(', ') + ')' : ''), links: links, personRefs: people(f.With),
          afiIdsGenerated: [], sharedId: null, qipRef: null, createdAt: null, resourceUrl: link, source: 'notes-import', importId: importId(f.Key) };
        // How many people took part (sessions delivered). Feeds the My week report.
        if (!_isNone(f.Attended)) op.entity.attendees = parseInt(f.Attended, 10);
        if (lo) op.loopEvidence = { afiId: lo.id, loopMovement: (_isNone(f.Movement) || f.Movement === 'none') ? 'progresses' : f.Movement };
      } else if (it.kind === 'update') {
        op.dest = 'Task changes';
        var ch = {};
        if (!_isNone(f.Do)) ch.doDate = _parseDate(f.Do);
        if (!_isNone(f.Due)) ch.date = _parseDate(f.Due);
        if (!_isNone(f.Status)) ch.status = f.Status;
        if (!_isNone(f.Detail)) ch.notes = f.Detail;
        op.entity = { entryId: _taskRef(f.Task, ctx) || String(f.Task).trim(), changes: ch, addSteps: _steps(f.Steps, id),
          date: ch.doDate || ch.date || null, importId: importId(f.Key) };
      } else if (it.kind === 'date') {
        var kind = _isNone(f.Kind) ? 'deadline' : f.Kind;
        op.dest = 'Calendar';
        op.entity = { entryId: id(), entryType: kind, title: it.title, date: _parseDate(f.Date),
          startTime: tm.start || null, endTime: tm.end || null, personRefs: people(f.With), areaCode: area(f.Area), status: null,
          notes: _isNone(f.Repeats) ? null : 'Repeats: ' + f.Repeats, linkedFocusId: fo ? fo.id : null,
          resourceUrl: link, source: 'notes-import', importId: importId(f.Key) };
      } else if (it.kind === 'focus') {
        var nf = newFocus['+' + f.Key.toUpperCase()];
        nf.tags = tg.codes;
        op.dest = 'Focuses';
        op.updatesFocus = !!nf.existingId;
        op.entity = { focusId: nf.id, focusType: _isNone(f.Type) ? 'theme' : f.Type.toLowerCase(), title: it.title,
          startDate: _parseDate(f.Date) || cap || null, what: f.What || '', why: f.Why || '', how: f.How || '', who: f.Who || '', impact: f.Impact || '',
          linkedAFIIds: [], linkedAreaCodes: area(f.Area) ? [area(f.Area)] : [],
          resources: _resources(f.Resources).filter(function (r) { return r.url; }).map(function (r) { return { resourceId: id(), title: r.title, url: r.url, fromLibrary: false, addedAt: null }; }),
          milestones: [], pinnedInstruments: [], status: _isNone(f.Status) ? 'active' : f.Status.toLowerCase(), reviewDate: null,
          frameworkTags: tg.codes, source: 'notes-import', importId: importId(f.Key) };
        if (link) op.entity.resources.push({ resourceId: id(), title: it.title, url: link, fromLibrary: false, addedAt: null });
      } else if (it.kind === 'milestone') {
        op.dest = 'Action plans';
        var item = function (t) { return { id: id(), text: t, done: false }; };
        op.entity = { focusId: fo ? fo.id : null, focusTitle: fo ? fo.title : '', milestone: { milestoneId: id(), title: it.title,
          dueDate: _parseDate(f.Due) || null, completedDate: null, state: _isNone(f.Status) ? 'not-started' : NI_MS_STATES[f.Status.toLowerCase()],
          successCriteria: _lines(f.Criteria).map(item), tasks: _lines(f.Steps).map(item), resources: [], notes: f.Detail || '',
          frameworkTags: tg.codes, importId: importId(f.Key) }, importId: importId(f.Key) };
        if (op.entity.milestone.dueDate) op.entity.date = op.entity.milestone.dueDate;
      } else if (it.kind === 'plan') {
        op.dest = 'Area action plan · ' + area(f.Area);
        op.entity = _planEntity(it, f, cap, area(f.Area), importId(f.Key));
      } else if (it.kind === 'cpd') {
        op.dest = 'My CPD';
        op.entity = { id: id(), title: it.title, date: _parseDate(f.Date) || cap || null,
          type: _isNone(f.Type) ? 'reading' : f.Type.toLowerCase(), notes: _isNone(f.Notes) ? '' : f.Notes,
          summary: _isNone(f.Summary) ? '' : f.Summary, actionsArising: _isNone(f.Detail) ? '' : f.Detail,
          confidenceRating: null, linkedFocusId: fo ? fo.id : null, resourceUrl: link,
          source: 'notes-import', importId: importId(f.Key) };
      }
      if (op.entity && ['evidence', 'action', 'note', 'date', 'meeting'].indexOf(it.kind) >= 0) op.entity.frameworkTags = op.tags;
      ops.push(op);
    });

    // Attach each action to its meeting, both ways.
    ops.forEach(function (op) {
      if (op.kind === 'action' && op.entity.sourceRef.entryId) {
        var mt = ops.filter(function (o) { return o.kind === 'meeting' && o.entity.entryId === op.entity.sourceRef.entryId; })[0];
        var aid = id();
        mt.entity.actions.push({ actionId: aid, title: op.title, deadline: op.entity.date, linkedTaskId: op.entity.entryId });
        op.entity.sourceRef.actionId = aid;
      }
    });
    return ops;
  }

  // Same shape as daiPlanParse (dai-plans.js) gives a Forms row, so the
  // area plans tab shows it the same way.
  function _planEntity(it, f, cap, areaCode, impId) {
    var v = function (k) { return _isNone(f[k]) ? '' : String(f[k]).trim(); };
    var fixed = _lines(f.Fixed).map(function (line) {
      var bits = line.split(/\s*[,;]\s*|\s+[–-]\s+/);
      return bits.length >= 3 ? { initials: bits[0], resource: bits[1], fix: bits.slice(2).join(', '), line: line } : { initials: '', resource: '', fix: '', line: line };
    });
    return {
      source: 'notes-import', fileName: 'From Claude', formId: impId, when: cap ? cap + 'T09:00:00' : null,
      email: '', name: v('Hoa'), title: it.title, areaRaw: areaCode, areaCode: areaCode,
      hoaInitials: v('Hoa'), dlInitials: v('Lead'), dateCompleted: _parseDate(f.Date) || '',
      position: v('Position'), strengths: v('Strengths'), gaps: v('Gaps'), takingNext: v('Next'), teamSaid: v('Team'),
      actions: NI_PLAN_ACTS.map(function (a) {
        var x = { id: a[1], where: v(a[0] + 'Now'), what: v(a[0] + 'Do'), how: v(a[0] + 'Know') };
        if (v(a[0] + 'Name')) x.name = v(a[0] + 'Name');
        return x;
      }),
      milestones: [1, 2, 3].map(function (n) {
        var raw = v('M' + n + 'When'), iso = _parseDate(raw);
        return { n: n, date: iso || '', dateText: iso ? '' : raw, willBeTrue: v('M' + n + 'True'), evidence: v('M' + n + 'Evidence') };
      }),
      fixed: fixed, blockers: v('Blockers'), support: v('Support'), qip: v('Qip'), importId: impId
    };
  }

  var api = { NI_HEADER: NI_HEADER, niParse: niParse, niBuild: niBuild, niParseDate: _parseDate, NI_EVIDENCE_TYPES: NI_EVIDENCE_TYPES, niInitialiseNames: niInitialiseNames, niSafeLink: _link, NI_KINDS: NI_KINDS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else { root.niParse = niParse; root.niBuild = niBuild; root.NI_HEADER = NI_HEADER; root.niParseDate = _parseDate; root.niInitialiseNames = niInitialiseNames; root.niSafeLink = _link; }
})(this);
