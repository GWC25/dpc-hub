/* ================================================================
   framework-tags.js — DPC Hub · v1.5 · 30/11/26
   v1.5: tag meanings checked against the toolkit PDF (v2.0, June 2026);
   Inclusion and Participation wording brought closer to the text.
   v1.4: every suggested tag is ticked. Each one carries a reason, so it
   is reported against; untick in the review if the reason does not hold.
   v1.3: ftCodesFor (one record's tags, saved or by rule) and ftTableRows
   (rows for Word and Excel reports), used by the Focus reports, the
   College Action Plan Overview and the Area Full Data Export.
   v1.2: the 34 LRA taxonomy themes map to framework tags (FT_LRA_MAP).
   Learning walks, instructional coaching and Quick Capture already record
   themes, so their evidence is tagged from the themes chosen (weight 2,
   ticked) as well as from the words in the summary.
   v1.1: the eight RAG dimensions map to framework tags (FT_RAG_MAP), so
   every area RAG score also reads as a score by Ofsted evaluation area,
   Equity in Education step and Pyramid layer (ftRagByTag).
   Framework tags: suggests where a piece of evidence, an action or a
   focus sits in three frameworks, so Graeme can report against them
   while he builds confidence with the language.

     ofsted:   Ofsted further education and skills inspection toolkit,
               for use on inspections from 1 September 2026 (June 2026
               update). Evaluation areas only, never grades.
     eie:      Equity in Education, the college's graduated model of
               support (assess, plan, do, review). The same cycle as the
               toolkit's "graduated approach" in Inclusion.
     pyramid:  Digital Learning Pyramid (Foundations, Inclusion,
               Innovation).

   How suggestions work
     Plain rules, no AI. Each rule looks for words in the text (and
     optionally the evidence type) and adds weight to one or more tags.
     Every tag a rule gives a reason for is ticked (Graeme, 30/11/26: if
     there is a rationale it goes in, because each tag is reported
     against). Weight still orders the list, strongest first.
     Tags already set on the linked focus are inherited at weight 1.
     Every suggestion carries the reason, in plain words, so the
     language is learned by seeing it applied.

   Data rules
     Tags are framework codes only. They never carry a name or learner
     detail, so they are safe anywhere the record goes.

   Also runs under Node (module.exports) for testing.
   ================================================================ */
(function (root) {
  'use strict';

  var FT_FRAMEWORKS = {
    ofsted: {
      label: 'Ofsted toolkit',
      long: 'Ofsted further education and skills inspection toolkit (for use from September 2026)',
      tags: {
        inclusion: { label: 'Inclusion',
          plain: 'High expectations for all, needs identified quickly and accurately, and a graduated approach (a continuous cycle of assess, plan, do and review) with trained staff. At the strong standard, leaders spot when extra support is no longer needed or can be reduced, so learners become more independent.' },
        leadership: { label: 'Leadership and governance',
          plain: 'Leaders know strengths and areas to develop and act on them. Professional learning is well planned. Staff wellbeing and workload are considered.' },
        skills: { label: 'Contribution to meeting skills needs',
          plain: 'Leaders work with employers and stakeholders to understand skills needs, and plan and teach the curriculum to meet them.' },
        ctt: { label: 'Curriculum, teaching and training',
          plain: 'A well-sequenced curriculum that is accessible to all, effective teaching, assessment that informs teaching, and teachers who get the expertise and resources they need through professional learning.' },
        achievement: { label: 'Achievement',
          plain: 'Learners progress from their starting points, achieve, and move on to positive destinations. Includes developing the English, mathematical and digital skills they need to study the curriculum.' },
        participation: { label: 'Participation and development',
          plain: 'Attendance, behaviour, wellbeing, wider development, careers, and planned support and activities for learners with high needs to develop their resilience, confidence and independence over time.' },
        safeguarding: { label: 'Safeguarding',
          plain: 'Arrangements that keep learners safe, including online.' }
      }
    },
    eie: {
      label: 'Equity in Education',
      long: 'Equity in Education: the college graduated model of support',
      tags: {
        assess: { label: 'Assess', plain: 'Finding out what a learner or group needs: starting points, screening, baselines, confidence checks.' },
        plan:   { label: 'Plan',   plain: 'Deciding the support: profiles, targets, action plans, agreeing what will be tried.' },
        'do':   { label: 'Do',     plain: 'Putting support into practice: training, coaching, tools in use in sessions, adapted resources.' },
        review: { label: 'Review', plain: 'Checking what worked: impact, outcomes, case studies, and reducing support as learners become independent.' }
      }
    },
    pyramid: {
      label: 'Digital Learning Pyramid',
      long: 'Digital Learning Pyramid',
      tags: {
        foundations: { label: 'Digital Foundations', plain: 'Secure basics: accessible resources, core Microsoft 365 use, Teams set up well, learner digital skills.' },
        inclusion:   { label: 'Digital Inclusion',   plain: 'Digital practice that removes barriers: assistive technology, inclusive design, universal offers.' },
        innovation:  { label: 'Digital Innovation',  plain: 'New practice and tools that change how learning happens: AI, Power Apps, new approaches.' }
      }
    }
  };

  // w: weight. any: regex on text. types: evidence types that also count.
  var FT_RULES = [
    { id: 'at', any: /\b(assistive tech\w*|read\s*(&|and)\s*write|immersive reader|dictat\w*|text[- ]to[- ]speech|read aloud|live captions?|screen reader|line focus|reader or scribe|readers and scribes|exam access)\b/i,
      tags: { 'ofsted:inclusion': 2, 'eie:do': 1, 'pyramid:inclusion': 2 },
      why: 'Assistive technology is how barriers are reduced and independence built.' },
    { id: 'independence', any: /\b(independen\w*|normal way of working|withdraw\w* support|fad\w* support|step\w* back|hand\w* (over|control))\b/i,
      tags: { 'ofsted:inclusion': 2, 'eie:review': 2 },
      why: 'Spotting when support can be reduced so learners become more independent is the strong standard in Inclusion.' },
    { id: 'send', any: /\b(SEND|high needs|education, health and care|EHC plans?|LSAs?|learning support|SEND leads?|access arrangements?)\b/,
      tags: { 'ofsted:inclusion': 2 },
      why: 'Work with or for learners with SEND or high needs sits in Inclusion.' },
    { id: 'eie-groups', any: /\b(equity in education|ESOL|free school meals|looked after|care leavers?|disadvantag\w*|low income|other barriers|graduated (approach|model))\b/i,
      tags: { 'ofsted:inclusion': 2 },
      why: 'Learners facing barriers are the focus of Inclusion and of Equity in Education.' },
    { id: 'assess', any: /\b(baseline|starting points?|initial assessment|screening|confidence (check|check-in)|diagnostic|identif\w* (needs|barriers)|registration)\b/i,
      tags: { 'eie:assess': 2 },
      why: 'Finding out needs and starting points is the assess step.' },
    { id: 'plan', any: /\b(action plans?|targets?|profiles?|plan outcomes?|support plans?|milestones?|agreed? (the|a) plan)\b/i,
      tags: { 'eie:plan': 2 },
      why: 'Setting targets and plans is the plan step.' },
    { id: 'accessible', any: /\b(accessib\w*|alt text|accessibility checker|WCAG|colour contrast|headings?|cognitive (load|overload)|UDL|universal design)\b/i,
      tags: { 'ofsted:ctt': 1, 'pyramid:foundations': 2, 'ofsted:inclusion': 1 },
      why: 'An accessible curriculum and resources sit in Curriculum, teaching and training, and in Digital Foundations.' },
    { id: 'cpd', any: /\b(CPD|training|coaching|coached|professional (learning|development)|teach ?meet|workshop|catch-up session|deliberate practice)\b/i,
      types: ['cpd-delivered', 'coaching', 'teach-meet'],
      tags: { 'ofsted:ctt': 2, 'ofsted:leadership': 1, 'eie:do': 1 },
      why: 'Giving teachers the expertise they need through professional learning sits in Curriculum, teaching and training.' },
    { id: 'quality', any: /\b(learning walks?|observ\w*|health checks?|audits?|quality review|deep dive|QIP|SAR|self-assessment)\b/i,
      types: ['learning-walk', 'securing-improvement'],
      tags: { 'ofsted:leadership': 2, 'ofsted:ctt': 1, 'eie:review': 1 },
      why: 'Leaders knowing the quality of provision and acting on it sits in Leadership and governance.' },
    { id: 'leaders', any: /\b(HoAs?|heads? of area|assistant principals?|governors?|strategy|strategic|task force|SLT|area managers?)\b/i,
      types: ['hoa-meeting'],
      tags: { 'ofsted:leadership': 2 },
      why: 'Work with leaders on strategy and priorities sits in Leadership and governance.' },
    { id: 'digital-skills', any: /\b(digital skills|essential digital|digital literacy|media literacy|AI literacy|Century|DigComp|digital capability)\b/i,
      tags: { 'ofsted:achievement': 2, 'pyramid:foundations': 1 },
      why: 'Learners developing the digital skills they need sits in Achievement.' },
    { id: 'employers', any: /\b(employers?|industry|LSIP|skills needs?|Skills England|Future Skills|employability|work placements?|V Levels?)\b/i,
      tags: { 'ofsted:skills': 2 },
      why: 'Meeting local and industry skills needs is its own evaluation area for colleges.' },
    { id: 'outcomes', any: /\b(case stud\w*|learner journeys?|impact|outcomes?|achievement|progress(ion)?|destinations?)\b/i,
      tags: { 'ofsted:achievement': 1, 'eie:review': 2 },
      why: 'Showing what changed for learners is the review step, and feeds Achievement.' },
    { id: 'participation', any: /\b(attendance|wellbeing|behaviour|careers|citizenship|volunteering|online harm|resilience|confidence and independence)\b/i,
      tags: { 'ofsted:participation': 2 },
      why: 'Attendance, wellbeing and wider development sit in Participation and development.' },
    { id: 'safety', any: /\b(safeguarding|online safety|e-?safety)\b/i,
      tags: { 'ofsted:safeguarding': 2 },
      why: 'Keeping learners safe sits in Safeguarding.' },
    { id: 'teaching', any: /\b(lessons?|questioning|explanations?|feedback|assessment|retrieval|modelling|Teams (class|channel|assignments?)|resources?)\b/i,
      tags: { 'ofsted:ctt': 1 },
      why: 'Day-to-day teaching and resources sit in Curriculum, teaching and training.' },
    { id: 'innovation', any: /\b(AI|Copilot|Power Apps?|agent|automation|innovat\w*|new curriculum|National Curriculum)\b/,
      tags: { 'pyramid:innovation': 2 },
      why: 'New tools and approaches sit in Digital Innovation.' },
    { id: 'learner-voice', any: /\b(learner voice|student voice|learner feedback|learners? (say|said|told))\b/i,
      tags: { 'eie:review': 2, 'ofsted:leadership': 1 },
      why: 'Asking learners what works is part of reviewing support, and of leaders knowing the quality of provision.' },
    { id: 'inclusive-practice', any: /\b(inclusive (practice|design|teaching)|universal offer|normalis\w*|stigma)\b/i,
      tags: { 'pyramid:inclusion': 2, 'ofsted:inclusion': 1 },
      why: 'Making inclusive practice ordinary for every learner sits in Digital Inclusion.' }
  ];

  var FT_AUTO = 1;

  // Each RAG dimension and the tags it evidences. Agreed 30/11/26; see
  // Files 04-quality-and-evidence/quality-reference/toolkit-v2-review.md.
  var FT_RAG_MAP = {
    staffCapability:         ['ofsted:ctt', 'eie:do', 'pyramid:foundations'],
    hoaLeadership:           ['ofsted:leadership', 'eie:plan'],
    infrastructure:          ['ofsted:leadership', 'pyramid:foundations'],
    digitalSkillsAssessment: ['ofsted:achievement', 'eie:assess', 'pyramid:foundations'],
    curriculumIntegration:   ['ofsted:ctt', 'eie:do', 'pyramid:inclusion'],
    learnerReadiness:        ['ofsted:achievement', 'ofsted:inclusion', 'eie:assess', 'pyramid:foundations'],
    accessibilityInclusion:  ['ofsted:inclusion', 'ofsted:ctt', 'eie:do', 'pyramid:inclusion'],
    digitalLeadEngagement:   ['ofsted:leadership', 'eie:review']
  };

  /* ftRagByTag(ragDimensions) -> { code: { avg, n, dims: [dimension ids] } }
     The plain mean of the scored dimensions that feed each tag. Tags with
     no scored dimension are left out. */
  function ftRagByTag(dims) {
    var acc = {};
    Object.keys(FT_RAG_MAP).forEach(function (d) {
      var sc = dims && dims[d] && Number(dims[d].score);
      if (!sc) return;
      FT_RAG_MAP[d].forEach(function (code) {
        var a = acc[code] = acc[code] || { sum: 0, n: 0, dims: [] };
        a.sum += sc; a.n += 1; a.dims.push(d);
      });
    });
    var out = {};
    Object.keys(acc).forEach(function (c) { out[c] = { avg: Math.round(acc[c].sum / acc[c].n * 10) / 10, n: acc[c].n, dims: acc[c].dims }; });
    return out;
  }

  // LRA taxonomy theme (schema.js LRA_TAXONOMY) -> tags. 30/11/26.
  var FT_LRA_MAP = {
    // Planning and Sequencing of Learning
    LI:  ['ofsted:ctt', 'eie:plan'],
    BB:  ['ofsted:ctt'],
    SP:  ['ofsted:ctt', 'ofsted:inclusion', 'eie:assess'],
    LL:  ['ofsted:ctt'],
    // Inclusive TLA & SEND
    PL:  ['ofsted:inclusion', 'eie:assess'],
    AR:  ['ofsted:inclusion', 'ofsted:ctt', 'eie:do', 'pyramid:foundations'],
    ARD: ['ofsted:inclusion', 'ofsted:ctt', 'eie:do', 'pyramid:foundations'],
    LL2: ['ofsted:achievement', 'ofsted:ctt'],
    NS:  ['ofsted:achievement', 'ofsted:ctt'],
    // Inclusive Learning Environment
    LE:  ['ofsted:participation'],
    LED: ['ofsted:ctt', 'ofsted:inclusion', 'pyramid:foundations'],
    RL:  ['ofsted:participation'],
    PR:  ['ofsted:participation'],
    BR:  ['ofsted:participation'],
    EAS: ['ofsted:inclusion', 'eie:do'],
    // Modelling and Professional Language
    PC:  ['ofsted:ctt'],
    LM:  ['ofsted:ctt'],
    SSL: ['ofsted:ctt', 'ofsted:achievement'],
    ISV: ['ofsted:skills', 'ofsted:ctt'],
    // Engagement, Collaboration and Independence
    AL:  ['ofsted:ctt', 'ofsted:achievement'],
    AE:  ['ofsted:ctt'],
    SS:  ['ofsted:inclusion', 'eie:review'],
    CL:  ['ofsted:ctt'],
    LI2: ['ofsted:inclusion', 'ofsted:participation', 'eie:review'],
    AT:  ['ofsted:inclusion', 'eie:do', 'pyramid:inclusion'],
    // Assessment, Feedback and Progress
    CU:  ['ofsted:ctt', 'eie:assess'],
    EQ:  ['ofsted:ctt'],
    EF:  ['ofsted:ctt'],
    EA:  ['ofsted:ctt', 'ofsted:achievement', 'eie:assess'],
    AP:  ['ofsted:inclusion', 'ofsted:ctt', 'eie:do'],
    // Personal Development and Wellbeing
    RTL: ['ofsted:participation'],
    RTW: ['ofsted:participation', 'ofsted:skills'],
    RFL: ['ofsted:participation'],
    FS:  ['ofsted:achievement', 'ofsted:participation']
  };
  function ftLraTagsFor(themeId) { return (FT_LRA_MAP[themeId] || []).slice(); }

  // True when at least one RAG dimension evidences the tag. Tags no
  // dimension feeds (Participation and development, Skills needs,
  // Safeguarding) are left out of the RAG views rather than shown empty.
  function ftFedByRag(code) { return Object.keys(FT_RAG_MAP).some(function (d) { return FT_RAG_MAP[d].indexOf(code) >= 0; }); }

  // Which tags each dimension feeds, as labels, for display.
  function ftRagTagsFor(dimId) { return (FT_RAG_MAP[dimId] || []).slice(); }

  function ftLabel(code) {
    var p = String(code || '').split(':'), fw = FT_FRAMEWORKS[p[0]];
    var t = fw && fw.tags[p[1]];
    return t ? fw.label + ': ' + t.label : String(code);
  }
  function ftPlain(code) {
    var p = String(code || '').split(':'), fw = FT_FRAMEWORKS[p[0]];
    var t = fw && fw.tags[p[1]];
    return t ? t.plain : '';
  }
  function ftIsCode(code) {
    var p = String(code || '').trim().toLowerCase().split(':');
    return p.length === 2 && !!FT_FRAMEWORKS[p[0]] && !!FT_FRAMEWORKS[p[0]].tags[p[1]];
  }
  function ftAllCodes() {
    var out = [];
    Object.keys(FT_FRAMEWORKS).forEach(function (fw) { Object.keys(FT_FRAMEWORKS[fw].tags).forEach(function (t) { out.push(fw + ':' + t); }); });
    return out;
  }

  // "ofsted:inclusion, eie:do" -> { ok: ['ofsted:inclusion','eie:do'], bad: [] }
  function ftParseList(v) {
    var ok = [], bad = [];
    String(v || '').split(/[,;\n]+/).map(function (s) { return s.trim().toLowerCase(); }).filter(Boolean).forEach(function (s) {
      if (ftIsCode(s)) { if (ok.indexOf(s) < 0) ok.push(s); } else bad.push(s);
    });
    return { ok: ok, bad: bad };
  }

  /* ftSuggest(text, opts) -> [{ code, label, weight, auto, why: [..] }]
     opts: { type: evidence type, inherit: [codes from the linked focus] } */
  function ftSuggest(text, opts) {
    opts = opts || {};
    var s = String(text || ''), score = {}, why = {};
    var add = function (code, w, reason) {
      score[code] = (score[code] || 0) + w;
      why[code] = why[code] || [];
      if (reason && why[code].indexOf(reason) < 0) why[code].push(reason);
    };
    FT_RULES.forEach(function (r) {
      var hit = r.any.test(s) || (r.types && opts.type && r.types.indexOf(opts.type) >= 0);
      if (!hit) return;
      Object.keys(r.tags).forEach(function (code) { add(code, r.tags[code], r.why); });
    });
    (opts.lraThemeIds || []).forEach(function (th) {
      var label = (typeof root.LRA_TAXONOMY !== 'undefined')
        ? ((root.LRA_TAXONOMY.reduce(function (all, c) { return all.concat(c.themes); }, []).filter(function (t) { return t.id === th; })[0] || {}).label || th) : th;
      (FT_LRA_MAP[th] || []).forEach(function (code) { add(code, 2, 'Learning walk theme: ' + label + '.'); });
    });
    (opts.inherit || []).forEach(function (code) { if (ftIsCode(code)) add(code, 1, 'The focus it is linked to carries this tag.'); });
    return Object.keys(score).map(function (code) {
      return { code: code, label: ftLabel(code), weight: score[code], auto: score[code] >= FT_AUTO, why: why[code] };
    }).sort(function (a, b) { return b.weight - a.weight || a.code.localeCompare(b.code); });
  }

  // Codes ticked by default: the explicit list if given, else the auto ones.
  function ftDefaultCodes(text, opts) {
    return ftSuggest(text, opts).filter(function (t) { return t.auto; }).map(function (t) { return t.code; });
  }

  // One activity record's tags: saved tags if it has them, otherwise the
  // rules (summary words, type, learning walk themes, linked focus).
  function ftCodesFor(r, inherit) {
    if (r && r.frameworkTags && r.frameworkTags.length) return r.frameworkTags.slice();
    return ftDefaultCodes((r && (r.summary || r.description || r.text)) || '', { type: r && r.activityType,
      inherit: inherit, lraThemeIds: ((r && r.lraThemeIds) || []).concat((r && r.hyperThemes) || []) });
  }

  /* Rows for a report table: [Framework, Part, Records, Meaning], one per
     tag with at least one record, frameworks in a fixed order. */
  function ftTableRows(cov, withMeaning) {
    var rows = [];
    ['ofsted', 'eie', 'pyramid'].forEach(function (fw) {
      Object.keys(FT_FRAMEWORKS[fw].tags).forEach(function (t) {
        var n = cov[fw + ':' + t] || 0;
        if (!n) return;
        var row = [FT_FRAMEWORKS[fw].label, FT_FRAMEWORKS[fw].tags[t].label, String(n)];
        if (withMeaning) row.push(FT_FRAMEWORKS[fw].tags[t].plain);
        rows.push(row);
      });
    });
    return rows;
  }

  // Tag counts over records that carry frameworkTags (or would, from rules).
  function ftCoverage(records, textOf, typeOf, inherit) {
    var out = {};
    (records || []).forEach(function (r) {
      var codes = (r.frameworkTags && r.frameworkTags.length) ? r.frameworkTags
        : ftDefaultCodes(textOf(r), { type: typeOf ? typeOf(r) : null, inherit: inherit,
            lraThemeIds: (r.lraThemeIds || []).concat(r.hyperThemes || []) });
      codes.forEach(function (c) { out[c] = (out[c] || 0) + 1; });
    });
    return out;
  }

  var api = { FT_FRAMEWORKS: FT_FRAMEWORKS, FT_RULES: FT_RULES, ftSuggest: ftSuggest, ftDefaultCodes: ftDefaultCodes,
    ftCodesFor: ftCodesFor, ftTableRows: ftTableRows,
    FT_LRA_MAP: FT_LRA_MAP, ftLraTagsFor: ftLraTagsFor,
    FT_RAG_MAP: FT_RAG_MAP, ftRagByTag: ftRagByTag, ftFedByRag: ftFedByRag, ftRagTagsFor: ftRagTagsFor,
    ftLabel: ftLabel, ftPlain: ftPlain, ftIsCode: ftIsCode, ftAllCodes: ftAllCodes, ftParseList: ftParseList, ftCoverage: ftCoverage };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else Object.keys(api).forEach(function (k) { root[k] = api[k]; });
})(this);
