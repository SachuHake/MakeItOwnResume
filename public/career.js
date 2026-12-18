// OWNOVA career tools: the screens for the ATS checker, cover letter, LinkedIn profile, HR emails, interview practice,
// job tracker, credits and membership. Loaded before app.js, which hands over its helpers (see "career tools" there).
(window.OwnovaExt = window.OwnovaExt || []).push((c) => {
  const { api, esc, ui, toast, openModal, $app, fmtDate } = c;
  const cfg = () => (c.config.career || { costs: {}, pack: {}, pro: {} });
  const on = () => !!cfg().on || c.isAdmin(c.me);
  const member = () => !!(c.me && (c.me.member || c.isAdmin(c.me)));
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

  const TOOLS = [
    { id: 'ats', icon: 'shield', name: 'ATS score checker', desc: 'See how company software reads your resume, and exactly what to fix.', href: '#/tools/ats' },
    { id: 'cover', icon: 'mail', name: 'Cover letter', desc: 'A letter for each job, written from your resume in seconds.', href: '#/tools/cover' },
    { id: 'linkedin', icon: 'users', name: 'LinkedIn profile', desc: 'Headline, About, experience and skills, ready to paste.', href: '#/tools/linkedin' },
    { id: 'email', icon: 'edit', name: 'HR emails', desc: 'Application, follow-up, thank-you, salary and resignation emails.', href: '#/tools/email' },
    { id: 'interview', icon: 'star', name: 'Interview practice', desc: 'Common questions with tips, plus questions from your own resume.', href: '#/tools/interview' },
    { id: 'jobs', icon: 'briefcase', name: 'Job tracker', desc: 'Every application on one board, with follow-up reminders.', href: '#/jobs' },
    { id: 'skills', icon: 'trend', name: 'Skill up', desc: 'Say what job you want. Get a plan of the skills to learn, from the basics to advanced, with projects and free lessons.', href: '#/tools/skills' },
    { id: 'learn', icon: 'cap', name: 'Education', desc: 'English and certification courses, from the basics to an advanced level, with quizzes and a certificate.', href: '#/learn' },
  ];
  // What a tool costs this person, as a short label
  function costTag(id) {
    if (id === 'jobs') return 'Free';
    if (id === 'learn') return member() ? 'Unlimited' : 'Free to start';
    if (member()) return 'Unlimited';
    const n = cfg().costs[id] || 0;
    if (id === 'interview') return n ? `Questions free · pack ${plural(n, 'credit')}` : 'Free';
    return n ? plural(n, 'credit') : 'Free';
  }
  const costBtn = (id) => (member() || !(cfg().costs[id] > 0) ? '' : ` <span class="cost">${plural(cfg().costs[id], 'credit')}</span>`);
  const tile = (t, small) => `<a class="tool-tile ${small ? 'sm' : ''} t-${t.id}" href="${t.href}"><span class="tt-ico">${ui(t.icon, small ? 20 : 24)}</span><span class="tt-txt"><b>${t.name}</b>${small ? '' : `<span>${t.desc}</span>`}</span><span class="tt-cost">${costTag(t.id)}</span></a>`;

  // ---------- small helpers ----------
  async function copyText(text, what = 'Copied') {
    try { await navigator.clipboard.writeText(text); }
    catch { const t = document.createElement('textarea'); t.value = text; document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove(); }
    toast(what);
  }
  // Download a file made by the server (needs the login), on the website or in the Android app.
  async function download(path, fileName) {
    const sent = c.store.token;
    const res = await fetch(c.API + path, { headers: { Authorization: 'Bearer ' + sent } });
    c.takeToken(res, sent);
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Could not create the file');
    const blob = await res.blob();
    if (c.isNative()) {
      const base64 = await new Promise((ok, bad) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = bad; r.readAsDataURL(blob); });
      const { Filesystem, Share } = window.Capacitor.Plugins;
      const saved = await Filesystem.writeFile({ path: fileName, data: base64, directory: 'CACHE' });
      await Share.share({ title: fileName, url: saved.uri, dialogTitle: 'Save or share' });
    } else {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = fileName; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    }
  }
  // After a tool ran: the new credit balance goes into the top bar.
  function tookCredits(r) { if (c.me && r && r.credits !== undefined && !c.me.member) { c.me.credits = r.credits; c.renderNav(); } }
  // A tool said "not enough credits": offer credits or membership instead of a dead end.
  function failed(e) {
    if (e.data && e.data.needCredits) {
      const m = openModal(`<div class="need-credits"><div class="nc-badge">${ui('zap', 26)}</div><h2>You need ${plural(e.data.cost, 'credit')}</h2>
        <p class="muted">You have ${plural(e.data.credits, 'credit')} left. Add credits, or become a member and use every tool as much as you like.</p>
        <div class="row" style="justify-content:center;gap:10px;flex-wrap:wrap"><a class="btn btn-primary" href="#/upgrade">${ui('star', 16)} See credits and membership</a></div></div>`);
      m.querySelector('a').onclick = () => m.close();
    } else toast(e.message, true);
  }
  const offCard = () => { $app.innerHTML = `<div class="card auth-wrap" style="text-align:center"><h2>Career tools are switched off right now</h2><p class="muted">Please come back a little later. Your resumes are still here.</p><a class="btn btn-ghost" href="#/dashboard">My resumes</a></div>`; };
  const back = (href = '#/tools', label = 'Career tools') => `<a class="btn btn-ghost btn-sm" href="${href}">← ${label}</a>`;
  const head = (eyebrow, title, sub, backHtml = back()) => `<div class="row tool-head"><div class="page-head" style="margin:0"><span class="eyebrow">${eyebrow}</span><h1>${title}</h1></div><span class="spacer"></span>${backHtml}</div>${sub ? `<p class="muted tool-sub">${sub}</p>` : ''}`;
  const resumePick = (list, sel) => `<div class="field"><label for="tResume">Resume to use</label><select id="tResume">${list.map((r) => `<option value="${r.id}" ${+sel === r.id ? 'selected' : ''}>${esc(r.title)} · ${esc(c.tplById(r.template).name)}</option>`).join('')}</select></div>`;
  const noResume = (what) => `<div class="card empty-state"><div class="es-ico">${ui('file', 30)}</div><h2>First, build your resume</h2><p class="muted">${what} is written from your resume, so you need one first. It takes a few minutes and is free.</p><a class="btn btn-primary btn-lg" href="#/templates">${ui('plus', 18)} Create my resume</a></div>`;
  // Details passed from the job tracker to a tool ("write a cover letter for this job")
  const prefill = { take() { try { const v = JSON.parse(sessionStorage.getItem('own_prefill') || 'null'); sessionStorage.removeItem('own_prefill'); return v || {}; } catch { return {}; } },
    set(v) { sessionStorage.setItem('own_prefill', JSON.stringify(v)); } };
  const jdField = (v = '', label = 'Job description <span class="muted">(optional, paste it for a better match)</span>') => `<div class="field"><label for="tJd">${label}</label><textarea id="tJd" rows="5" maxlength="6000" placeholder="Paste the job advert here">${esc(v)}</textarea></div>`;
  const busy = (btn, text) => { const old = btn.innerHTML; btn.disabled = true; btn.innerHTML = `<span class="spin"></span> ${text}`; return () => { btn.disabled = false; btn.innerHTML = old; }; };

  // ---------- career hub ----------
  async function viewTools() {
    const here = location.hash;
    if (!on()) return offCard();
    const me = c.me;
    let sum = null;
    if (me) { await c.loadMe(); c.renderNav(); try { sum = await api('/api/career/summary'); } catch {} }
    if (location.hash !== here) return;
    const free = cfg().freeCredits;
    $app.innerHTML = `
      <section class="tools-hero">
        <div class="mesh"><i class="m1"></i><i class="m2"></i></div>
        <div class="th-in">
          <div><div class="eyebrow light">Career tools</div><h1>Everything for your job search, in one place</h1>
            <p>Check your resume, write the letter, fix your LinkedIn, learn the skills you are missing, track every application and walk into the interview prepared.</p></div>
          ${me ? `<a class="th-wallet" href="#/upgrade">${member() ? `${ui('star', 20)}<b>Member</b><span>Unlimited tools</span>` : `${ui('zap', 20)}<b>${c.me.credits ?? 0}</b><span>credits left · get more</span>`}</a>`
            : `<div class="th-cta"><a class="btn btn-white btn-lg" href="#/register" data-join>${ui('zap', 18)} Start free${free ? ` · ${free} credits` : ''}</a><a class="th-login" href="#/login" data-join>I already have an account</a></div>`}
        </div>
      </section>
      <div class="tool-grid">${TOOLS.map((t) => tile(t)).join('')}</div>
      ${sum && sum.recent.length ? `<h2 class="sub-h">Your documents</h2><div class="doc-list">${sum.recent.map(docItem).join('')}</div>` : ''}
      ${me ? '' : `<div class="notice info" style="margin-top:18px">${ui('check', 14)} Free to start: the ATS check, the job tracker and the interview questions cost nothing. ${free ? `New accounts get ${free} free credits for the writing tools.` : ''}</div>`}`;
    // A visitor who signs up from here comes straight back to the tools.
    $app.querySelectorAll('[data-join]').forEach((a) => (a.onclick = () => sessionStorage.setItem('mior_next', '#/tools')));
    bindDocs(() => viewTools());
  }
  const KIND = { cover: ['Cover letter', 'mail'], linkedin: ['LinkedIn profile', 'users'], email: ['HR email', 'edit'], interview: ['Interview pack', 'star'], skills: ['Skill-up plan', 'trend'] };
  const docHref = (d) => (d.kind === 'interview' ? '#/tools/interview' : `#/tools/${d.kind}/${d.id}`);
  const docItem = (d) => `<div class="doc-item"><a href="${docHref(d)}"><span class="d-ico">${ui((KIND[d.kind] || [])[1] || 'file', 18)}</span><span class="di-txt"><b>${esc(d.title)}</b><span>${(KIND[d.kind] || [d.kind])[0]} · ${esc(fmtDate(d.updatedAt))}</span></span></a><button class="icon-btn danger" data-deldoc="${d.id}" title="Delete">${ui('trash', 15)}</button></div>`;
  function bindDocs(redraw) {
    $app.querySelectorAll('[data-deldoc]').forEach((b) => (b.onclick = async () => {
      if (!confirm('Delete this document?')) return;
      try { await api('/api/career/docs/' + b.dataset.deldoc, { method: 'DELETE' }); toast('Deleted'); redraw(); } catch (e) { toast(e.message, true); }
    }));
  }

  // ---------- ATS checker ----------
  async function viewAts(resumeId) {
    const here = location.hash;
    if (!on()) return offCard();
    const resumes = await api('/api/resumes');
    if (location.hash !== here) return;
    if (!resumes.length) { $app.innerHTML = head('ATS score checker', 'Check your resume') + noResume('The ATS check'); return; }
    const sel = resumes.find((r) => r.id === +resumeId) || resumes[0];
    $app.innerHTML = `${head('ATS score checker', 'How does company software read your resume?', 'Most companies filter resumes with software (an ATS) before a person sees them. This check scores your resume the same way and tells you what to fix.')}
      <div class="tool-cols">
        <form class="card tool-form" id="atsForm">
          ${resumePick(resumes, sel.id)}
          ${jdField('', 'Job description <span class="muted">(optional: paste it to see which keywords you are missing)</span>')}
          <button class="btn btn-primary btn-lg" style="width:100%">${ui('shield', 17)} Check my resume${costBtn('ats')}</button>
          <p class="small muted" style="margin:10px 0 0">${costTag('ats') === 'Free' ? 'Free. Check as often as you like after every change.' : ''}</p>
        </form>
        <div id="atsOut"><div class="card empty-state soft"><div class="es-ico">${ui('shield', 30)}</div><h2>Your score appears here</h2><p class="muted">Choose a resume and press Check. It takes a second.</p></div></div>
      </div>`;
    const show = (r) => {
      document.getElementById('atsOut').innerHTML = atsResult(r);
      // "Learn the missing skills" takes this resume and job description to the skill-up plan.
      const su = $app.querySelector('[data-skillup]');
      if (su) su.onclick = () => prefill.set({ resumeId: r.resumeId, goal: val('tJd') || (r.input && r.input.jd) || '' });
    };
    // The last check of this resume is shown straight away.
    const last = async () => {
      try {
        const docs = await api('/api/career/docs?kind=ats');
        const d = docs.find((x) => x.resumeId === +document.getElementById('tResume').value);
        if (d && location.hash === here) { const full = await api('/api/career/docs/' + d.id); show({ ...full.output, resumeId: d.resumeId, when: d.updatedAt, input: full.input }); }
      } catch {}
    };
    document.getElementById('tResume').onchange = last; last();
    document.getElementById('atsForm').onsubmit = async (e) => {
      e.preventDefault();
      const done = busy(e.target.querySelector('button'), 'Checking…');
      try {
        const r = await api('/api/career/ats', { method: 'POST', body: { resumeId: +document.getElementById('tResume').value, jd: document.getElementById('tJd').value } });
        tookCredits(r); show(r);
        if (window.innerWidth < 900) document.getElementById('atsOut').scrollIntoView({ behavior: 'smooth' });
      } catch (ex) { failed(ex); }
      done();
    };
  }
  const tone = (n) => (n >= 80 ? 'good' : n >= 60 ? 'mid' : 'low');
  function atsResult(r) {
    const lv = { high: ['High', 'bad'], medium: ['Medium', 'warn'], low: ['Low', 'ok'] };
    const fix = (sec) => (sec === 'template' ? 'Change template' : 'Fix in editor');
    return `<div class="card ats-card">
      <div class="ats-top">
        <div class="ring ${tone(r.score)}" style="--p:${r.score}"><div><b>${r.score}</b><span>out of 100</span></div></div>
        <div><h2>${esc(r.verdict)}</h2><p class="muted small">${r.withJd ? 'Scored against the job description you pasted.' : 'General check. Paste a job description to also check its keywords.'}${r.when ? ` Checked ${esc(fmtDate(r.when))}.` : ''}</p>
          <a class="btn btn-primary btn-sm" href="#/edit/${r.resumeId}">${ui('edit', 15)} Open resume and fix</a></div>
      </div>
      <div class="ats-cats">${r.categories.map((k) => { const p = Math.round((k.score / k.max) * 100); return `<div class="ats-cat"><div class="row"><span>${esc(k.label)}</span><span class="spacer"></span><b>${k.score}/${k.max}</b></div><div class="bar"><i class="${tone(p)}" style="width:${p}%"></i></div></div>`; }).join('')}</div>
      ${r.keywords ? `<h3>Keywords of this job</h3>
        <div class="kw"><div><span class="small muted">In your resume (${r.keywords.matched.length})</span><div class="chips">${r.keywords.matched.map((k) => `<span class="kchip yes">${ui('check', 12)} ${esc(k)}</span>`).join('') || '<span class="small muted">None yet</span>'}</div></div>
        <div><span class="small muted">Missing (${r.keywords.missing.length})</span><div class="chips">${r.keywords.missing.map((k) => `<span class="kchip no">${esc(k)}</span>`).join('') || '<span class="small muted">Nothing missing</span>'}</div></div></div>` : ''}
      <h3>What to fix ${r.issues.length ? `<span class="count">${r.issues.length}</span>` : ''}</h3>
      ${r.issues.length ? `<ul class="issues">${r.issues.map((i) => `<li><span class="badge ${lv[i.level][1]}">${lv[i.level][0]}</span><span>${esc(i.text)}</span><a class="small" href="#/edit/${r.resumeId}">${fix(i.sec)}</a></li>`).join('')}</ul>` : '<p class="muted">Nothing to fix. Well done.</p>'}
      ${r.good.length ? `<h3>What is already good</h3><ul class="goods">${r.good.map((g) => `<li>${ui('check', 15)} ${esc(g)}</li>`).join('')}</ul>` : ''}
      <div class="next-steps"><span class="small muted">Next:</span><a class="btn btn-ghost btn-sm" href="#/tools/cover">${ui('mail', 15)} Write a cover letter</a>${r.keywords && r.keywords.missing.length ? `<a class="btn btn-ghost btn-sm" href="#/tools/skills" data-skillup>${ui('trend', 15)} Learn the missing skills</a>` : ''}<a class="btn btn-ghost btn-sm" href="#/tools/interview">${ui('star', 15)} Practise the interview</a></div>
    </div>`;
  }

  // ---------- writing tools: cover letter, LinkedIn profile, HR email ----------
  const DOC = {
    cover: {
      eyebrow: 'Cover letter', title: 'Write a cover letter', sub: 'Tell us the company and the role. The letter is written from your resume, and you can edit every word.',
      cta: 'Write my cover letter', icon: 'mail', api: '/api/career/cover', what: 'A cover letter',
      form: (f) => `<div class="grid2"><div class="field"><label for="fCompany">Company</label><input id="fCompany" maxlength="100" placeholder="e.g. Infosys" value="${esc(f.company || '')}" required></div>
          <div class="field"><label for="fRole">Job title you are applying for</label><input id="fRole" maxlength="100" placeholder="e.g. Software Engineer" value="${esc(f.role || '')}" required></div>
          <div class="field"><label for="fManager">Hiring manager's name <span class="muted">(optional)</span></label><input id="fManager" maxlength="80" placeholder="e.g. Ms. Anjali Rao" value="${esc(f.manager || '')}"></div>
          <div class="field"><label for="fTone">Tone</label><select id="fTone">${[['professional', 'Professional'], ['friendly', 'Friendly'], ['confident', 'Confident']].map(([v, l]) => `<option value="${v}" ${f.tone === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div></div>
        ${jdField(f.jd)}
        <div class="field"><label for="fExtra">Anything else to mention <span class="muted">(optional)</span></label><textarea id="fExtra" rows="2" maxlength="600" placeholder="e.g. I can join within 15 days.">${esc(f.extra || '')}</textarea></div>`,
      read: () => ({ company: val('fCompany'), role: val('fRole'), manager: val('fManager'), tone: val('fTone'), jd: val('tJd'), extra: val('fExtra') }),
    },
    linkedin: {
      eyebrow: 'LinkedIn profile', title: 'Polish your LinkedIn profile', sub: 'Recruiters search LinkedIn every day. Get a headline, About section, experience and skills written from your resume, ready to paste.',
      cta: 'Write my LinkedIn profile', icon: 'users', api: '/api/career/linkedin', what: 'Your LinkedIn profile',
      form: (f) => `<div class="field"><label for="fTarget">Job title you want next <span class="muted">(optional)</span></label><input id="fTarget" maxlength="100" placeholder="Leave empty to use the title on your resume" value="${esc(f.targetRole || f.role || '')}"></div>${jdField(f.jd, 'A job description you like <span class="muted">(optional, to pick the right skills)</span>')}`,
      read: () => ({ targetRole: val('fTarget'), jd: val('tJd') }),
    },
    email: {
      eyebrow: 'HR emails', title: 'Write an email to HR', sub: 'Choose what you need to say. The email is written from your resume and ready to send.',
      cta: 'Write my email', icon: 'edit', api: '/api/career/email', what: 'The email',
    },
  };
  const val = (id) => { const el = document.getElementById(id); return el ? el.value.trim() : ''; };
  const EMAIL_FIELDS = {
    role: ['Job title', 'e.g. Marketing Executive'], company: ['Company', 'e.g. Tata Consultancy Services'], recipient: ['Who you are writing to', 'e.g. Rahul Mehta'],
    date: ['Date', 'e.g. 12 January 2027'], amount: ['Salary you expect', 'e.g. ₹8 LPA'], note: ['Something you discussed', 'e.g. the new mobile app project'], source: ['Where you saw the job', 'e.g. LinkedIn'],
  };
  const DATE_LABEL = { followup: 'Date you applied', thanks: 'Interview date', accept: 'Joining date', resign: 'Last working day', extension: 'Joining date you want' };

  function docTool(kind) {
    return async (docId) => {
      const here = location.hash, T = DOC[kind];
      if (!on()) return offCard();
      const [resumes, history, types, doc] = await Promise.all([api('/api/resumes'), api('/api/career/docs?kind=' + kind),
        kind === 'email' ? api('/api/career/email-types') : null, docId ? api('/api/career/docs/' + docId).catch(() => null) : null]);
      if (location.hash !== here) return;
      if (!resumes.length) { $app.innerHTML = head(T.eyebrow, T.title) + noResume(T.what); return; }
      const f = { ...prefill.take(), ...(doc ? doc.input : {}) };
      let type = f.type || 'apply';
      const emailForm = () => {
        const t = types.find((x) => x.id === type) || types[0];
        return `<div class="field"><label>What do you need to write?</label><div class="type-grid">${types.map((x) => `<button type="button" class="type-btn ${x.id === t.id ? 'active' : ''}" data-type="${x.id}"><b>${x.label}</b><span>${x.desc}</span></button>`).join('')}</div></div>
          <div class="grid2">${t.fields.map((k) => `<div class="field"><label for="e_${k}">${k === 'date' ? DATE_LABEL[t.id] || 'Date' : EMAIL_FIELDS[k][0]}${['role', 'company'].includes(k) ? '' : ' <span class="muted">(optional)</span>'}</label><input id="e_${k}" maxlength="120" placeholder="${EMAIL_FIELDS[k][1]}" value="${esc(val('e_' + k) || f[k] || '')}"></div>`).join('')}
            <div class="field"><label for="fTone">Tone</label><select id="fTone"><option value="professional">Professional</option><option value="friendly" ${f.tone === 'friendly' ? 'selected' : ''}>Friendly</option></select></div></div>`;
      };
      $app.innerHTML = `${head(T.eyebrow, T.title, T.sub)}
        <div class="tool-cols">
          <div>
            <form class="card tool-form" id="docForm">
              ${resumePick(resumes, doc ? doc.resumeId : f.resumeId)}
              <div id="docFields">${kind === 'email' ? emailForm() : T.form(f)}</div>
              <button class="btn btn-primary btn-lg" style="width:100%">${ui('sparkles', 17)} ${T.cta}${costBtn(kind)}</button>
              ${cfg().ai ? `<p class="small muted ai-note">${ui('sparkles', 13)} Written by AI from your resume. Your phone, email and address are never sent to it.</p>` : ''}
            </form>
            ${history.length ? `<details class="card history" ${doc ? '' : 'open'}><summary>Your earlier ${kind === 'email' ? 'emails' : kind === 'cover' ? 'cover letters' : 'profiles'} <span class="count">${history.length}</span></summary><div class="doc-list">${history.map(docItem).join('')}</div></details>` : ''}
          </div>
          <div id="docOut">${doc ? '' : `<div class="card empty-state soft"><div class="es-ico">${ui(T.icon, 30)}</div><h2>${T.what} appears here</h2><p class="muted">Fill in the form and press the button. You can edit, copy and download the result.</p></div>`}</div>
        </div>`;
      const bindTypes = () => $app.querySelectorAll('[data-type]').forEach((b) => (b.onclick = () => { type = b.dataset.type; document.getElementById('docFields').innerHTML = emailForm(); bindTypes(); }));
      if (kind === 'email') bindTypes();
      bindDocs(() => docTool(kind)(docId));
      const show = (d) => { document.getElementById('docOut').innerHTML = docResult(kind, d); bindResult(kind, d); };
      if (doc) show(doc);
      document.getElementById('docForm').onsubmit = async (e) => {
        e.preventDefault();
        const body = kind === 'email' ? { type, tone: val('fTone'), ...Object.fromEntries(Object.keys(EMAIL_FIELDS).map((k) => [k, val('e_' + k)])) } : T.read();
        const done = busy(e.target.querySelector('button.btn-primary'), 'Writing…');
        try {
          const r = await api(T.api, { method: 'POST', body: { ...body, resumeId: +val('tResume') } });
          tookCredits(r); show(r);
          toast(`${T.what.replace(/^The /, 'Your ').replace(/^A /, 'Your ')} is ready`);
          if (window.innerWidth < 900) document.getElementById('docOut').scrollIntoView({ behavior: 'smooth' });
        } catch (ex) { failed(ex); }
        done();
      };
    };
  }
  // "HEADLINE (pick one)\n...\n\nABOUT\n..." -> [{ title, body }]
  function sections(text) {
    const out = [];
    String(text || '').split(/\n(?=[A-Z][A-Z ()]{3,}\n)/).forEach((part) => { const [t, ...rest] = part.split('\n'); if (rest.join('').trim()) out.push({ title: t.trim(), body: rest.join('\n').trim() }); });
    return out;
  }
  function docResult(kind, d) {
    const o = d.output || {};
    const top = `<div class="doc-top"><input id="docTitle" class="doc-title" value="${esc(d.title)}" maxlength="120" aria-label="Name of this document"><span class="save-pill" id="docSave">Saved</span></div>`;
    const next = `<div class="next-steps"><span class="small muted">Next:</span><a class="btn btn-ghost btn-sm" href="#/jobs">${ui('briefcase', 15)} Track this application</a><a class="btn btn-ghost btn-sm" href="#/tools/interview">${ui('star', 15)} Practise the interview</a></div>`;
    if (kind === 'linkedin') {
      const secs = sections(o.text);
      return `<div class="card doc-card">${top}
        ${secs.map((s, i) => `<div class="li-sec"><div class="row"><h3>${esc(s.title)}</h3><span class="spacer"></span><button class="btn btn-ghost btn-sm" data-copysec="${i}">${ui('file', 14)} Copy</button></div><pre>${esc(s.body)}</pre></div>`).join('')}
        ${(o.tips || []).length ? `<div class="li-sec tips"><h3>Five quick wins on LinkedIn</h3><ul class="goods">${o.tips.map((t) => `<li>${ui('check', 15)} ${esc(t)}</li>`).join('')}</ul></div>` : ''}
        <div class="doc-actions"><button class="btn btn-primary" id="docCopy">${ui('file', 16)} Copy everything</button><a class="btn btn-ghost" href="https://www.linkedin.com/in/" target="_blank" rel="noopener">Open LinkedIn</a></div>${next}</div>`;
    }
    return `<div class="card doc-card">${top}
      ${kind === 'email' ? `<div class="field"><label for="docSubject">Subject</label><input id="docSubject" value="${esc(o.subject || '')}" maxlength="200"></div>` : ''}
      <textarea id="docText" class="doc-text" rows="${kind === 'email' ? 14 : 22}" spellcheck="true">${esc(kind === 'email' ? o.body || '' : o.text || '')}</textarea>
      <div class="doc-actions"><button class="btn btn-primary" id="docCopy">${ui('file', 16)} Copy</button>
        ${kind === 'email' ? `<button class="btn btn-ghost" id="docMail">${ui('mail', 16)} Open in email app</button>` : ''}
        <button class="btn btn-ghost" id="docPdf">${ui('download', 16)} Download PDF</button></div>
      <p class="small muted" style="margin:10px 0 0">Read it once and change anything that does not sound like you. Your changes are saved automatically.</p>${next}</div>`;
  }
  function bindResult(kind, d) {
    const o = d.output || {};
    const $text = document.getElementById('docText'), $sub = document.getElementById('docSubject'), $title = document.getElementById('docTitle'), $save = document.getElementById('docSave');
    const full = () => (kind === 'email' ? `Subject: ${$sub.value}\n\n${$text.value}` : $text ? $text.value : o.text || '');
    let timer = null;
    const save = async () => {
      try { await api('/api/career/docs/' + d.id, { method: 'PUT', body: { title: $title.value, ...($text && { text: full() }), ...($sub && { subject: $sub.value }) } }); $save.textContent = 'Saved'; $save.className = 'save-pill'; }
      catch (e) { $save.textContent = 'Not saved'; $save.className = 'save-pill err'; }
    };
    const changed = () => { $save.textContent = 'Saving…'; $save.className = 'save-pill busy'; clearTimeout(timer); timer = setTimeout(save, 800); };
    [$text, $sub, $title].forEach((el) => el && el.addEventListener('input', changed));
    document.getElementById('docCopy').onclick = () => copyText(full(), 'Copied. Paste it where you need it.');
    const secs = sections(o.text);
    $app.querySelectorAll('[data-copysec]').forEach((b) => (b.onclick = () => copyText(secs[+b.dataset.copysec].body, 'Copied. Paste it into LinkedIn.')));
    const pdf = document.getElementById('docPdf');
    if (pdf) pdf.onclick = async () => {
      const done = busy(pdf, 'Preparing…');
      try { clearTimeout(timer); await save(); await download(`/api/career/docs/${d.id}/pdf`, ($title.value.replace(/[^\w]+/g, '_').replace(/^_|_$/g, '') || 'document') + '.pdf'); toast('PDF downloaded'); }
      catch (e) { toast(e.message, true); }
      done();
    };
    const mail = document.getElementById('docMail');
    if (mail) mail.onclick = () => { location.href = `mailto:?subject=${encodeURIComponent($sub.value)}&body=${encodeURIComponent($text.value)}`; };
  }

  // ---------- interview practice ----------
  async function viewInterview() {
    const here = location.hash;
    if (!on()) return offCard();
    const [resumes, first] = await Promise.all([api('/api/resumes'), api('/api/career/interview')]);
    if (location.hash !== here) return;
    let data = first, tab = sessionStorage.getItem('own_ivtab') || 'bank';
    const f = prefill.take();
    if (f.company || f.role) tab = 'pack';
    const CATS = () => [['hr', 'HR round'], ...(data.fresher ? [['fresher', 'Fresher questions']] : []), ['behavioural', 'Behavioural (STAR)'], ['role', data.familyLabel + ' questions']];
    const done = (q) => { const s = data.saved[q.id]; return !!(s && (s.confident || (s.answer || '').trim().length > 20)); };
    const qCard = (q) => {
      const s = data.saved[q.id] || {};
      const draft = s.answer != null && s.answer !== '' ? s.answer : q.answer || '';
      return `<details class="q-card ${done(q) ? 'done' : ''}" data-q="${q.id}"><summary><span class="q-tick">${ui('check', 13)}</span><span>${esc(q.q)}</span></summary>
        <div class="q-body"><div class="q-tip">${ui('sparkles', 14)} <span>${esc(q.tip)}</span></div>
          ${q.sample ? `<details class="q-sample"><summary>${ui('eye', 14)} See a sample answer</summary><p>${esc(q.sample)}</p><div class="row"><span class="small muted">This is an example. Use your own company, work and numbers.</span><span class="spacer"></span><button type="button" class="btn btn-ghost btn-sm" data-use>Use it as my draft</button></div></details>` : ''}
          <textarea rows="${q.answer ? 6 : 4}" maxlength="3000" placeholder="Type your answer here, then say it aloud. It is saved automatically.">${esc(draft)}</textarea>
          <label class="q-conf"><input type="checkbox" ${s.confident ? 'checked' : ''}> I can answer this confidently</label></div></details>`;
    };
    function draw() {
      const all = data.questions, n = all.filter(done).length;
      const pack = data.packs[0];
      $app.innerHTML = `${head('Interview practice', 'Walk in prepared', 'Open a question, read the tip and the sample answer, then type your own answer and say it aloud. Tick it when you are confident.')}
        <div class="tabs iv-tabs"><button data-ivtab="bank" class="${tab === 'bank' ? 'active' : ''}">${ui('star', 16)}<span>Common questions</span></button><button data-ivtab="pack" class="${tab === 'pack' ? 'active' : ''}">${ui('user', 16)}<span>Questions from my resume</span></button></div>
        ${tab === 'bank' ? `
          <div class="card iv-progress"><div class="row"><b>${n} of ${all.length} practised</b><span class="spacer"></span><span class="small muted">${n === all.length ? 'All done. You are ready.' : n ? 'Keep going.' : 'Start with the first three.'}</span></div><div class="bar"><i class="${tone((n / all.length) * 100)}" style="width:${(n / all.length) * 100}%"></i></div></div>
          ${CATS().map(([k, l]) => { const qs = all.filter((q) => q.cat === k); return qs.length ? `<h2 class="sub-h">${l} <span class="count">${qs.filter(done).length}/${qs.length}</span></h2><div class="q-list">${qs.map(qCard).join('')}</div>` : ''; }).join('')}`
        : !resumes.length ? noResume('Your personal interview pack') : `
          <div class="tool-cols">
            <form class="card tool-form" id="packForm">
              <p class="small muted" style="margin-top:0">An interviewer reads your resume and asks about it. Get those questions now, each with a draft answer built from your own details.</p>
              ${resumePick(resumes, data.resumeId)}
              <div class="grid2"><div class="field"><label for="fRole">Job you are interviewing for</label><input id="fRole" maxlength="100" placeholder="e.g. Team Lead" value="${esc(f.role || (pack ? pack.input.role : '') || '')}"></div>
                <div class="field"><label for="fCompany">Company <span class="muted">(optional)</span></label><input id="fCompany" maxlength="100" value="${esc(f.company || (pack ? pack.input.company : '') || '')}"></div></div>
              ${jdField('')}
              <button class="btn btn-primary btn-lg" style="width:100%">${ui('sparkles', 17)} ${pack ? 'Make a new pack' : 'Make my interview pack'}${costBtn('interview')}</button>
            </form>
            <div>${pack ? `<h2 class="sub-h" style="margin-top:0">${esc(pack.title)}</h2><div class="q-list">${pack.output.questions.map(qCard).join('')}</div>` : `<div class="card empty-state soft"><div class="es-ico">${ui('user', 30)}</div><h2>Your personal questions appear here</h2><p class="muted">Built from your resume: your jobs, your numbers and your skills.</p></div>`}</div>
          </div>`}`;
      $app.querySelectorAll('[data-ivtab]').forEach((b) => (b.onclick = () => { tab = b.dataset.ivtab; sessionStorage.setItem('own_ivtab', tab); draw(); }));
      $app.querySelectorAll('.q-card').forEach((card) => {
        const id = card.dataset.q, ta = card.querySelector('textarea'), cb = card.querySelector('input[type=checkbox]');
        let t = null;
        const save = async () => {
          data.saved[id] = { answer: ta.value, confident: cb.checked };
          card.classList.toggle('done', cb.checked || ta.value.trim().length > 20);
          try { await api('/api/career/interview/answer', { method: 'PUT', body: { qid: id, answer: ta.value, confident: cb.checked } }); } catch (e) { toast(e.message, true); }
        };
        ta.addEventListener('input', () => { clearTimeout(t); t = setTimeout(save, 900); });
        cb.addEventListener('change', save);
        const use = card.querySelector('[data-use]');
        if (use) use.onclick = () => {
          if (ta.value.trim() && !confirm('Replace what you have typed with the sample answer?')) return;
          ta.value = card.querySelector('.q-sample p').textContent; ta.rows = 8; ta.focus(); save(); toast('Now change it to your own details');
        };
      });
      const pf = document.getElementById('packForm');
      if (pf) pf.onsubmit = async (e) => {
        e.preventDefault();
        const stop = busy(pf.querySelector('button'), 'Reading your resume…');
        try {
          const r = await api('/api/career/interview/pack', { method: 'POST', body: { resumeId: +val('tResume'), role: val('fRole'), company: val('fCompany'), jd: val('tJd') } });
          tookCredits(r);
          data = await api('/api/career/interview?resumeId=' + r.resumeId);
          toast('Your interview pack is ready'); draw();
        } catch (ex) { failed(ex); stop(); }
      };
    }
    draw();
  }

  // ---------- skill up ----------
  // The skills the person is missing for the job they want, each with four steps to tick off.
  const STEPS = ['Study these topics', 'Practise on a project', 'Add it to your resume', 'Be ready to talk about it'];
  const learnLinks = (name, adv) => {
    const q = (t) => encodeURIComponent(`${name} ${t}`);
    return [['Video lessons', `https://www.youtube.com/results?search_query=${q(adv ? 'tutorial' : 'full course for beginners')}`], ['Lessons in Hindi', `https://www.youtube.com/results?search_query=${q('course in Hindi')}`],
      ['Free courses', `https://www.google.com/search?q=${q('free course with certificate')}`]];
  };
  async function viewSkills(docId) {
    const here = location.hash;
    if (!on()) return offCard();
    const [resumes, history, doc] = await Promise.all([api('/api/resumes'), api('/api/career/docs?kind=skills'), docId ? api('/api/career/docs/' + docId).catch(() => null) : null]);
    if (location.hash !== here) return;
    const title = 'Learn the skills your next job needs';
    if (!resumes.length) { $app.innerHTML = head('Skill up', title) + noResume('Your skill-up plan'); return; }
    // Without a plan in the address, the newest plan is shown: people come back to tick off steps.
    let plan = doc || (!docId && history[0] ? await api('/api/career/docs/' + history[0].id).catch(() => null) : null);
    if (location.hash !== here) return;
    const pre = prefill.take();
    const f = { ...(plan ? plan.input : {}), ...pre };
    $app.innerHTML = `${head('Skill up', title, 'Tell us what you want in your own words. We read your resume and give you a plan: the skills to learn, from the basics to an advanced level, with a project for each and free lessons.')}
      <div class="tool-cols">
        <div>
          <form class="card tool-form" id="skillForm">
            ${resumePick(resumes, plan && !pre.resumeId ? plan.resumeId : f.resumeId)}
            <div class="field"><label for="fGoal">What do you want to achieve?</label>
              <textarea id="fGoal" rows="4" maxlength="6000" placeholder="Write it your way, or paste a job advert">${esc(f.goal || '')}</textarea>
              <div class="sk-ideas">${['I want to become a data analyst', 'I want a senior role and a better salary', 'I am a fresher and want my first job'].map((t) => `<button type="button" data-idea>${t}</button>`).join('')}</div></div>
            <button class="btn btn-primary btn-lg" style="width:100%">${ui('trend', 17)} ${plan ? 'Make a new plan' : 'Make my skill-up plan'}${costBtn('skills')}</button>
            ${cfg().ai ? `<p class="small muted ai-note">${ui('sparkles', 13)} Planned by AI from your resume. Your phone, email and address are never sent to it.</p>` : ''}
          </form>
          ${history.length > 1 ? `<details class="card history"><summary>Your earlier plans <span class="count">${history.length}</span></summary><div class="doc-list">${history.map(docItem).join('')}</div></details>` : ''}
        </div>
        <div id="skillOut"></div>
      </div>`;
    $app.querySelectorAll('[data-idea]').forEach((b) => (b.onclick = () => { const g = document.getElementById('fGoal'); g.value = b.textContent; g.focus(); }));
    bindDocs(() => viewSkills(docId));
    const $out = document.getElementById('skillOut');
    function draw() {
      if (!plan) { $out.innerHTML = `<div class="card empty-state soft"><div class="es-ico">${ui('trend', 30)}</div><h2>Your plan appears here</h2><p class="muted">Enter the job you want and press the button.</p></div>`; return; }
      const o = plan.output, done = new Set(o.done || []), all = o.skills.length * STEPS.length;
      const pct = all ? Math.round((done.size / all) * 100) : 0;
      const n = (s) => STEPS.filter((_, i) => done.has(`${s.id}:${i}`)).length;
      const next = o.skills.find((s) => n(s) < STEPS.length);
      const stepText = (s, i) => [`<ul>${s.learn.map((t) => `<li>${esc(t)}</li>`).join('')}</ul><div class="sk-links">${learnLinks(s.name, s.level === 'advanced').map(([l, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${ui('eye', 13)} ${l}</a>`).join('')}</div>`,
        `<p>${esc(s.project)}</p>`, `<p>${esc(s.resume)}</p>`, `<p>Interviewers may ask: “${esc(s.question)}” Write your answer and say it aloud.</p><a class="small" href="#/tools/interview">Practise interview questions →</a>`][i];
      $out.innerHTML = `<div class="card sk-top">
          <div class="ring ${tone(pct)}" style="--p:${pct}"><div><b>${pct}%</b><span>done</span></div></div>
          <div><h2>${esc(o.role)}</h2>
            <p class="muted small">${plural(o.skills.length, 'skill')} to learn · ${done.size} of ${all} steps done${plan.ai ? ' · planned by AI' : ''}</p>
            <p class="sk-next">${pct === 100 ? `${ui('check', 15)} Plan finished. Update your resume and check its ATS score again.` : next ? `${ui('zap', 15)} Next: <b>${esc(STEPS[[0, 1, 2, 3].find((i) => !done.has(`${next.id}:${i}`))])}</b> for ${esc(next.name)}` : ''}</p></div>
        </div>
        ${o.have && o.have.length ? `<div class="card sk-have"><span class="small muted">Already on your resume</span><div class="chips">${o.have.map((k) => `<span class="kchip yes">${ui('check', 12)} ${esc(k)}</span>`).join('')}</div></div>` : ''}
        <h2 class="sub-h">Skills to learn</h2>
        <div class="q-list">${o.skills.map((s, k) => `<details class="q-card sk-card ${n(s) === STEPS.length ? 'done' : ''}" ${next && s.id === next.id ? 'open' : ''}>
          <summary><span class="q-tick">${ui('check', 13)}</span><span class="sk-name"><b>${esc(s.name)}${s.level === 'advanced' ? ' <i class="sk-adv">Advanced</i>' : ''}</b><span>${esc((o.plan[k] || {}).weeks || '')} · ${n(s)}/${STEPS.length} steps</span></span></summary>
          <div class="q-body">${s.why ? `<div class="q-tip">${ui('sparkles', 14)} <span>${esc(s.why)}</span></div>` : ''}
            ${STEPS.map((label, i) => `<div class="sk-step ${done.has(`${s.id}:${i}`) ? 'done' : ''}"><label><input type="checkbox" data-step="${s.id}:${i}" ${done.has(`${s.id}:${i}`) ? 'checked' : ''}> <b>${i + 1}. ${label}</b></label>${stepText(s, i)}</div>`).join('')}</div></details>`).join('')}</div>
        <div class="next-steps"><span class="small muted">When you finish a skill:</span><a class="btn btn-ghost btn-sm" href="#/edit/${plan.resumeId}">${ui('edit', 15)} Add it to my resume</a><a class="btn btn-ghost btn-sm" href="#/tools/ats/${plan.resumeId}">${ui('shield', 15)} Check ATS score</a></div>`;
      $out.querySelectorAll('[data-step]').forEach((cb) => (cb.onchange = async () => {
        const open = [...$out.querySelectorAll('.sk-card')].map((d) => d.open);
        if (cb.checked) done.add(cb.dataset.step); else done.delete(cb.dataset.step);
        o.done = [...done];
        draw();
        $out.querySelectorAll('.sk-card').forEach((d, i) => { d.open = open[i]; });       // keep the cards the way the person had them
        try { await api('/api/career/docs/' + plan.id, { method: 'PUT', body: { done: o.done } }); if (done.size === all) toast('Plan finished. Well done!'); }
        catch (e) { toast(e.message, true); }
      }));
    }
    draw();
    document.getElementById('skillForm').onsubmit = async (e) => {
      e.preventDefault();
      const stop = busy(e.target.querySelector('button'), 'Reading your resume…');
      try {
        const r = await api('/api/career/skills', { method: 'POST', body: { resumeId: +val('tResume'), goal: val('fGoal') } });
        tookCredits(r); plan = r; draw(); toast('Your skill-up plan is ready');
        if (window.innerWidth < 900) $out.scrollIntoView({ behavior: 'smooth' });
      } catch (ex) { failed(ex); }
      stop();
    };
  }

  // ---------- job tracker ----------
  const COLS = [['wishlist', 'Wishlist', 'To apply'], ['applied', 'Applied', 'Waiting to hear'], ['interview', 'Interview', 'In progress'], ['offer', 'Offer', 'You did it'], ['rejected', 'Closed', 'Not this time']];
  async function viewJobs() {
    const here = location.hash;
    if (!on()) return offCard();
    let [jobs, resumes] = await Promise.all([api('/api/jobs'), api('/api/resumes')]);
    if (location.hash !== here) return;
    const today = new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 10);     // India date
    const nice = (d) => new Date(d + 'T00:00:00').toLocaleDateString([], { day: 'numeric', month: 'short' });
    const due = (j) => j.followUp && ['wishlist', 'applied', 'interview'].includes(j.status) && j.followUp <= today;
    const card = (j) => `<div class="job-card" draggable="true" data-job="${j.id}">
        <b>${esc(j.company)}</b>${j.role ? `<span class="jc-role">${esc(j.role)}</span>` : ''}
        <div class="jc-meta">${j.location ? `<span>${esc(j.location)}</span>` : ''}${j.appliedOn ? `<span>${ui('clock', 12)} ${nice(j.appliedOn)}</span>` : ''}${j.salary ? `<span>${esc(j.salary)}</span>` : ''}</div>
        ${j.followUp && ['wishlist', 'applied', 'interview'].includes(j.status) ? `<span class="jc-follow ${due(j) ? 'due' : ''}">${ui('clock', 12)} ${due(j) ? (j.followUp === today ? 'Follow up today' : 'Follow-up overdue') : 'Follow up ' + nice(j.followUp)}</span>` : ''}
        <select class="jc-move" data-move="${j.id}" aria-label="Move to">${COLS.map(([k, l]) => `<option value="${k}" ${j.status === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
      </div>`;
    function draw() {
      const n = (k) => jobs.filter((j) => j.status === k).length;
      const sent = jobs.filter((j) => j.status !== 'wishlist').length, heard = n('interview') + n('offer');
      $app.innerHTML = `${head('Job tracker', 'Your applications', 'Add every job you apply to. Move the card as things happen, and set a follow-up date so nothing is forgotten.', `<button class="btn btn-primary" id="addJob">${ui('plus', 17)} Add a job</button>`)}
        <div class="job-stats"><div><b>${jobs.length}</b><span>Jobs tracked</span></div><div><b>${sent}</b><span>Applied</span></div><div><b>${n('interview')}</b><span>Interviews</span></div><div><b>${n('offer')}</b><span>Offers</span></div><div><b>${sent ? Math.round((heard / sent) * 100) + '%' : '–'}</b><span>Reply rate</span></div></div>
        ${jobs.some(due) ? `<div class="notice warn small">${ui('clock', 14)} <b>${plural(jobs.filter(due).length, 'follow-up')} due.</b> A short, polite email doubles your chance of a reply. <a href="#/tools/email">Write a follow-up email</a></div>` : ''}
        ${jobs.length ? `<div class="board">${COLS.map(([k, l, s]) => `<div class="col c-${k}" data-col="${k}"><div class="col-head"><b>${l}</b><span class="count">${n(k)}</span><span class="small muted">${s}</span></div><div class="col-body">${jobs.filter((j) => j.status === k).map(card).join('') || '<div class="col-empty">Drop a job here</div>'}</div></div>`).join('')}</div>`
          : `<div class="card empty-state"><div class="es-ico">${ui('briefcase', 30)}</div><h2>Track your first application</h2><p class="muted">People who track their applications follow up on time and get more interviews. Add the job you applied to most recently.</p><button class="btn btn-primary btn-lg" id="addJob2">${ui('plus', 18)} Add a job</button></div>`}`;
      const add = () => edit(null);
      document.getElementById('addJob').onclick = add;
      const a2 = document.getElementById('addJob2'); if (a2) a2.onclick = add;
      const move = async (id, status) => {
        const j = jobs.find((x) => x.id === +id); if (!j || j.status === status) return;
        try { Object.assign(j, await api('/api/jobs/' + id, { method: 'PUT', body: { status } })); draw(); if (status === 'offer') toast('Congratulations on the offer! 🎉'); else if (status === 'interview') toast('Interview! Time to practise.'); }
        catch (e) { toast(e.message, true); }
      };
      $app.querySelectorAll('[data-move]').forEach((s) => { s.onclick = (e) => e.stopPropagation(); s.onchange = () => move(s.dataset.move, s.value); });
      $app.querySelectorAll('.job-card').forEach((el) => {
        el.onclick = () => edit(jobs.find((x) => x.id === +el.dataset.job));
        el.ondragstart = (e) => { e.dataTransfer.setData('text/plain', el.dataset.job); el.classList.add('drag'); };
        el.ondragend = () => el.classList.remove('drag');
      });
      $app.querySelectorAll('.col').forEach((col) => {
        col.ondragover = (e) => { e.preventDefault(); col.classList.add('over'); };
        col.ondragleave = () => col.classList.remove('over');
        col.ondrop = (e) => { e.preventDefault(); col.classList.remove('over'); move(e.dataTransfer.getData('text/plain'), col.dataset.col); };
      });
    }
    function edit(j) {
      const v = j || { status: 'applied', appliedOn: today };
      const m = openModal(`<h2 style="margin-top:0">${j ? 'Edit job' : 'Add a job'}</h2>
        <form id="jobForm"><div class="grid2">
          <div class="field"><label for="jCompany">Company</label><input id="jCompany" maxlength="100" required value="${esc(v.company || '')}" placeholder="e.g. Wipro"></div>
          <div class="field"><label for="jRole">Job title</label><input id="jRole" maxlength="100" value="${esc(v.role || '')}" placeholder="e.g. Data Analyst"></div>
          <div class="field"><label for="jStatus">Stage</label><select id="jStatus">${COLS.map(([k, l]) => `<option value="${k}" ${v.status === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
          <div class="field"><label for="jLoc">City</label><input id="jLoc" maxlength="100" value="${esc(v.location || '')}" placeholder="e.g. Pune / Remote"></div>
          <div class="field"><label for="jApplied">Date applied</label><input id="jApplied" type="date" value="${esc(v.appliedOn || '')}"></div>
          <div class="field"><label for="jFollow">Remind me to follow up on</label><input id="jFollow" type="date" value="${esc(v.followUp || '')}"></div>
          <div class="field"><label for="jSalary">Salary offered or expected</label><input id="jSalary" maxlength="60" value="${esc(v.salary || '')}" placeholder="e.g. ₹6 LPA"></div>
          <div class="field"><label for="jResume">Resume you sent</label><select id="jResume"><option value="">—</option>${resumes.map((r) => `<option value="${r.id}" ${v.resumeId === r.id ? 'selected' : ''}>${esc(r.title)}</option>`).join('')}</select></div></div>
          <div class="field"><label for="jLink">Link to the job advert</label><input id="jLink" maxlength="500" value="${esc(v.link || '')}" placeholder="https://"></div>
          <div class="field"><label for="jNotes">Notes</label><textarea id="jNotes" rows="3" maxlength="3000" placeholder="HR contact, interview rounds, what they asked…">${esc(v.notes || '')}</textarea></div>
          <div class="error" id="jErr"></div>
          <div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn btn-primary">${j ? 'Save' : 'Add job'}</button>${j ? `<button type="button" class="btn btn-bad" id="jDel">Delete</button>` : ''}<span class="spacer"></span>${j && j.link ? `<a class="btn btn-ghost btn-sm" href="${esc(j.link)}" target="_blank" rel="noopener noreferrer">Open advert</a>` : ''}</div>
          ${j ? `<div class="job-next"><span class="small muted">For this job:</span><button type="button" class="btn btn-ghost btn-sm" data-go="cover">${ui('mail', 14)} Cover letter</button><button type="button" class="btn btn-ghost btn-sm" data-go="email">${ui('edit', 14)} Follow-up email</button><button type="button" class="btn btn-ghost btn-sm" data-go="interview">${ui('star', 14)} Interview prep</button></div>` : ''}
        </form>`);
      // A new job with no follow-up date: suggest one week after applying.
      const $ap = m.querySelector('#jApplied'), $fu = m.querySelector('#jFollow');
      const suggest = () => { if (!j && !$fu.dataset.touched && $ap.value) $fu.value = new Date(new Date($ap.value + 'T00:00:00Z').getTime() + 7 * 86400000).toISOString().slice(0, 10); };
      $fu.oninput = () => { $fu.dataset.touched = '1'; }; $ap.oninput = suggest; suggest();
      m.querySelector('#jobForm').onsubmit = async (e) => {
        e.preventDefault();
        const g = (id) => m.querySelector('#' + id).value;
        const body = { company: g('jCompany'), role: g('jRole'), status: g('jStatus'), location: g('jLoc'), appliedOn: g('jApplied'), followUp: g('jFollow'), salary: g('jSalary'), resumeId: g('jResume'), link: g('jLink'), notes: g('jNotes') };
        try {
          if (j) Object.assign(j, await api('/api/jobs/' + j.id, { method: 'PUT', body })); else jobs.unshift(await api('/api/jobs', { method: 'POST', body }));
          m.close(); toast(j ? 'Saved' : 'Job added'); draw();
        } catch (ex) { m.querySelector('#jErr').textContent = ex.message; }
      };
      const del = m.querySelector('#jDel');
      if (del) del.onclick = async () => { if (!confirm('Delete this job from your board?')) return; await api('/api/jobs/' + j.id, { method: 'DELETE' }); jobs = jobs.filter((x) => x !== j); m.close(); toast('Deleted'); draw(); };
      m.querySelectorAll('[data-go]').forEach((b) => (b.onclick = () => {
        prefill.set({ company: j.company, role: j.role, resumeId: j.resumeId, ...(b.dataset.go === 'email' && { type: j.status === 'interview' ? 'thanks' : 'followup', date: j.appliedOn ? nice(j.appliedOn) : '' }) });
        m.close(); location.hash = '#/tools/' + b.dataset.go;
      }));
    }
    draw();
    // Opened from a reminder on the dashboard: show that job.
    const open = sessionStorage.getItem('own_openjob'); sessionStorage.removeItem('own_openjob');
    if (open) { const j = jobs.find((x) => x.id === +open); if (j) edit(j); }
  }

  // ---------- credits and membership ----------
  async function viewUpgrade() {
    const here = location.hash;
    await c.loadMe(); c.renderNav();
    const info = await api('/api/career/credits');
    if (location.hash !== here) return;
    const k = cfg(), me = c.me, admin = c.isAdmin(me);
    const save = k.pro.month * 12 - k.pro.year;
    const costs = [['cover', 'Cover letter'], ['linkedin', 'LinkedIn profile'], ['email', 'HR email'], ['interview', 'Interview pack'], ['ats', 'ATS check']];
    const prem = (k.premium || []).length;
    $app.innerHTML = `${head('Credits and membership', 'Get more from OWNOVA', '', back('#/tools'))}
      <div class="wallet-card ${me.member ? 'pro' : ''}">
        <div>${admin ? `<b>Admin account</b><span>Every tool is unlimited for admins.</span>` : me.member ? `<b>${ui('star', 18)} You are a member</b><span>Unlimited career tools, unlimited resume downloads${prem ? ' and premium templates' : ''} until <b>${esc(fmtDate(me.memberUntil))}</b>.</span>`
          : `<b>${ui('zap', 18)} ${plural(info.credits ?? 0, 'credit')} left</b><span>${costs.filter(([t]) => k.costs[t] > 0).map(([t, l]) => `${l}: ${k.costs[t]}`).join(' · ') || 'All tools are free right now.'}</span>`}</div>
      </div>
      ${admin ? '' : `<div class="up-grid">
        ${k.pro.on ? `<div class="up-card featured"><span class="ribbon">Best value</span><h3>Yearly membership</h3><div class="amt">₹${k.pro.year}<small> / year</small></div><p class="small">${save > 0 ? `Save ₹${save} compared with paying monthly` : 'One payment for the whole year'}</p>
            <ul><li>${ui('check', 15)} Unlimited use of every career tool</li><li>${ui('check', 15)} Unlimited resume downloads, no daily limit</li>${prem ? `<li>${ui('check', 15)} ${plural(prem, 'premium template')}</li>` : ''}<li>${ui('check', 15)} 365 days from payment</li></ul>
            <a class="btn btn-white btn-lg" href="#/buy/pro_year">${me.member ? 'Add a year' : 'Become a member'}</a></div>
          <div class="up-card"><h3>Monthly membership</h3><div class="amt">₹${k.pro.month}<small> / month</small></div><p class="small muted">Perfect while you are job hunting</p>
            <ul><li>${ui('check', 15)} Unlimited use of every career tool</li><li>${ui('check', 15)} Unlimited resume downloads, no daily limit</li>${prem ? `<li>${ui('check', 15)} ${plural(prem, 'premium template')}</li>` : ''}<li>${ui('check', 15)} 30 days from payment</li></ul>
            <a class="btn btn-primary btn-lg" href="#/buy/pro_month">${me.member ? 'Add 30 days' : 'Get 30 days'}</a></div>` : ''}
        ${k.pack.on ? `<div class="up-card"><h3>Credit pack</h3><div class="amt">₹${k.pack.price}<small> · ${k.pack.credits} credits</small></div><p class="small muted">Pay only for what you use. Credits never expire.</p>
            <ul>${costs.filter(([t]) => k.costs[t] > 0).slice(0, 3).map(([t, l]) => `<li>${ui('check', 15)} ${Math.floor(k.pack.credits / k.costs[t])} × ${l}</li>`).join('')}<li>${ui('check', 15)} Job tracker and question bank stay free</li></ul>
            <a class="btn btn-ghost btn-lg" href="#/buy/credits">Buy ${k.pack.credits} credits</a></div>` : ''}
      </div>
      <p class="small muted center">Paid once by UPI. A membership does not renew by itself: nothing is ever charged automatically.</p>`}
      ${info.ledger.length ? `<h2 class="sub-h">Your credit history</h2><div class="card table-wrap"><table><tr><th>Date</th><th>What</th><th>Credits</th></tr>${info.ledger.map((l) => `<tr><td class="small">${esc(fmtDate(l.created_at))}</td><td>${esc(l.reason)}</td><td><b class="${l.delta > 0 ? 'plus' : 'minus'}">${l.delta > 0 ? '+' : ''}${l.delta}</b></td></tr>`).join('')}</table></div>` : ''}`;
  }

  // Pay for credits or a membership: the same UPI flow as a resume download (see viewPay in app.js).
  async function viewBuy(plan) {
    const here = location.hash;
    await c.loadMe(); c.renderNav();
    if (location.hash !== here) return;
    const k = cfg(), me = c.me, upi = c.config.upi || {};
    const P = { credits: [`${k.pack.credits} credits`, k.pack.price, k.pack.on, 'Added to your account as soon as the payment is confirmed. Credits never expire.'],
      pro_month: ['Monthly membership', k.pro.month, k.pro.on, 'Unlimited career tools and resume downloads for 30 days.'],
      pro_year: ['Yearly membership', k.pro.year, k.pro.on, 'Unlimited career tools and resume downloads for 365 days.'] }[plan];
    if (!P[2] || !k.on) { $app.innerHTML = `<div class="card auth-wrap"><h2>This is not on sale right now</h2><a class="btn btn-ghost" href="#/upgrade">← Back</a></div>`; return; }
    if (!upi.enabled) { $app.innerHTML = `<div class="card auth-wrap"><h2>Payments are not available right now</h2><p class="muted">Online payment is being set up. Please try again a little later.</p><a class="btn btn-ghost" href="#/upgrade">← Back</a></div>`; return; }
    const mob = String(me.phone || '').replace(/\D/g, '').slice(-10);
    $app.innerHTML = `${head('Payment', P[0], '', back('#/upgrade', 'Back'))}
      <div class="pay"><div class="card" style="text-align:center"><div class="upi-box">
          <div class="qr-head"><span class="small muted">Amount to pay</span><div class="price" id="payAmt">₹${P[1]}</div></div>
          <div class="qr-frame upi-frame" id="upiFrame" hidden><div class="qr-paid" id="qrPaid"><div class="tick">${ui('check', 34)}</div><b>Payment received</b><span>₹${P[1]}</span></div></div>
          <div class="upi-methods" id="upiMethods"><span>Google Pay</span><span>PhonePe</span><span>Paytm</span><span>BHIM</span><span>Any UPI app</span></div>
          <div class="field upi-mobile" id="upiMobile"><label for="mobile">Mobile number <span class="req">*</span></label><input id="mobile" type="tel" inputmode="numeric" maxlength="16" placeholder="10-digit mobile number" value="${esc(mob)}" autocomplete="tel" required></div>
          <button class="btn btn-primary btn-lg" id="payBtn" type="button">${ui('lock', 16)} <span>Pay ₹${P[1]} with UPI</span></button>
          <div id="upiState"></div>
          <div class="upi-secure">${ui('shield', 14)} ${upi.house ? 'Secure UPI payment, straight to our bank account' : 'Secure UPI payment via UPIGateway'}</div>
          <div class="pay-terms"><b>Payments are final and non-refundable.</b> By paying you agree to our <a href="/terms" target="_blank" rel="noopener">Terms</a> and <a href="/refund" target="_blank" rel="noopener">Refund policy</a>.</div>
        </div></div>
        <div class="card"><h3 style="margin-top:0">${P[0]}</h3><p class="muted">${P[3]}</p>
          <ol class="small" style="padding-left:18px"><li>Enter your mobile number and press <b>Pay with UPI</b>. The payment page opens ${c.isNative() ? 'in your browser' : 'in a new tab'}.</li><li>Pay with any UPI app.</li>
          <li>${upi.house ? 'Enter the UTR / Transaction No. from your UPI app there and press <b>I have paid</b>. We check the payment and accept it.' : 'This page shows <b>Payment received</b> by itself.'}</li></ol>
          <div class="order-ref" id="orderRef"></div>
          <a class="btn btn-primary" id="doneBtn" href="#/tools" hidden>Go to the career tools</a></div></div>`;
    const btn = document.getElementById('payBtn'), state = document.getElementById('upiState'), mobileEl = document.getElementById('mobile');
    let order = null, poll = null;
    const number = () => mobileEl.value.replace(/\D/g, '').replace(/^(?:91|0)(?=\d{10}$)/, '');
    const openPage = (url, tab) => { if (tab && !tab.closed) tab.location.href = url; else if (c.isNative() || !window.open(url, '_blank')) location.href = url; };
    btn.onclick = async () => {
      if (order) return openPage(order.paymentUrl);
      if (!/^[6-9]\d{9}$/.test(number())) { state.innerHTML = '<div class="error">Enter your 10-digit mobile number.</div>'; mobileEl.focus(); return; }
      btn.disabled = true; state.innerHTML = '';
      const tab = c.isNative() ? null : window.open('about:blank', '_blank');
      try {
        order = await api('/api/pay/upi', { method: 'POST', body: { plan, mobile: number() } });
        if (location.hash !== here) { if (tab) tab.close(); return; }
        document.getElementById('orderRef').innerHTML = `${ui('ticket', 15)} Order <b>${esc(order.code)}</b> · ₹${esc(order.amount)}`;
        openPage(order.paymentUrl, tab);
        state.innerHTML = `<div class="qr-waiting"><span class="dot"></span> ${upi.house ? 'Pay in the payment page, enter your UTR there and press "I have paid". This page updates as soon as we accept it.' : 'Finish the payment in the payment page. This page confirms automatically.'}</div>`;
        btn.disabled = false; btn.innerHTML = `${ui('lock', 16)} Open the payment page again`;
        const started = Date.now();
        poll = setInterval(async () => {
          if (location.hash !== here || Date.now() - started > 30 * 60000) return clearInterval(poll);
          try {
            const st = await api(`/api/pay/order/${order.code}/status`);
            if (st.status !== 'paid') return;
            clearInterval(poll);
            document.getElementById('upiFrame').hidden = false; document.getElementById('qrPaid').classList.add('show');
            ['upiMethods', 'upiMobile', 'upiState', 'payBtn'].forEach((id) => { document.getElementById(id).hidden = true; });
            document.getElementById('orderRef').innerHTML = `${ui('check', 15)} Order <b>${esc(order.code)}</b> paid`;
            document.getElementById('doneBtn').hidden = false;
            await c.loadMe(); c.renderNav();
            toast(plan === 'credits' ? `Payment received! You now have ${c.me.credits} credits.` : 'Payment received! You are a member now.');
          } catch {}
        }, 4000);
      } catch (ex) { if (tab) tab.close(); btn.disabled = false; state.innerHTML = `<div class="error">${esc(ex.message)}</div>`; }
    };
  }

  // ---------- pieces shown on other screens ----------
  // Dashboard: the job-search journey, reminders and the tools.
  async function dashboard(box) {
    if (!box) return;
    let s;
    try { s = await api('/api/career/summary'); } catch { return; }
    if (!box.isConnected) return;
    const doneN = s.journey.filter((j) => j.done).length, pct = Math.round((doneN / s.journey.length) * 100);
    const next = s.journey.find((j) => !j.done);
    box.innerHTML = `
      ${s.followUps.length ? `<div class="notice warn remind">${ui('clock', 16)}<div><b>${plural(s.followUps.length, 'follow-up')} due</b>${s.followUps.map((f) => `<a href="#/jobs" data-openjob="${f.id}">${esc(f.company)}${f.role ? ' · ' + esc(f.role) : ''}</a>`).join('')}</div></div>` : ''}
      <div class="journey card">
        <div class="j-head"><div class="ring sm ${tone(pct)}" style="--p:${pct}"><div><b>${doneN}/${s.journey.length}</b></div></div>
          <div><h2>Your job-search journey</h2><p class="muted small">${next ? `Next step: <a href="${next.href}">${next.label}</a>` : 'All steps done. Keep applying and keep your board up to date.'}</p></div>
          ${next ? `<a class="btn btn-primary" href="${next.href}">${next.label} →</a>` : ''}</div>
        <div class="j-steps">${s.journey.map((j, i) => `<a class="j-step ${j.done ? 'done' : j === next ? 'next' : ''}" href="${j.href}"><span class="j-n">${j.done ? ui('check', 14) : i + 1}</span><span><b>${j.label}</b><span>${esc(j.hint)}</span></span></a>`).join('')}</div>
      </div>
      <h2 class="sub-h">Career tools</h2>
      <div class="tool-grid sm">${TOOLS.map((t) => tile(t, true)).join('')}</div>`;
    box.querySelectorAll('[data-openjob]').forEach((a) => (a.onclick = () => sessionStorage.setItem('own_openjob', a.dataset.openjob)));
  }
  // Home page: what else the site does besides resumes.
  const homeSection = () => `<section class="home-sec"><div class="sec-head center"><span class="eyebrow">More than a resume</span><h2>Your whole job search in one app</h2><p class="muted">From the first draft to the offer letter. No other website needed.</p></div>
    <div class="tool-grid">${TOOLS.map((t) => tile(t)).join('')}</div></section>`;

  // ---------- admin: Control panel > Career tools ----------
  function adminHtml(d, isSuper) {
    const s = d.settings, st = d.stats;
    const num = (id, label, v, min, max, hint = '') => `<div class="field"><label for="${id}">${label}${hint ? ` <span class="muted">· ${hint}</span>` : ''}</label><input id="${id}" type="number" min="${min}" max="${max}" step="1" value="${v}" required ${isSuper ? '' : 'disabled'}></div>`;
    const sw = (id, label, v) => `<label class="row sw"><input type="checkbox" class="tgl" role="switch" id="${id}" ${v ? 'checked' : ''} ${isSuper ? '' : 'disabled'}> <span><b>${label}</b> <span class="badge ${v ? 'ok' : 'bad'}">${v ? 'ON' : 'OFF'}</span></span></label>`;
    return `<div class="career-kpis">
        <div><b>${st.members}</b><span>Members now</span></div><div><b>₹${Number(st.toolRevenue).toLocaleString('en-IN')}</b><span>From credits and membership</span></div>
        <div><b>${st.activeUsers}</b><span>Users of the tools, last 7 days</span></div><div><b>${st.docs}</b><span>Documents written</span></div><div><b>${st.jobs}</b><span>Jobs tracked</span></div><div><b>${st.creditsHeld}</b><span>Credits held by users</span></div>
      </div>
      <h3 class="tbl-title">${ui('bars', 18)} How much each tool is used</h3>
      <table><tr><th>Tool</th><th>Last 24 hours</th><th>Last 7 days</th><th>Last 30 days</th><th>Price</th></tr>
        ${d.usage.map((u) => `<tr><td><b>${u.label}</b></td><td>${u.today}</td><td>${u.week}</td><td>${u.month}</td><td class="small">${s.costs[u.tool] ? plural(s.costs[u.tool], 'credit') : 'Free'}</td></tr>`).join('')}</table>
      <form id="careerForm" class="career-set">
        <h3 class="tbl-title">${ui('gear', 18)} Settings ${isSuper ? '' : '<span class="muted small" style="font-weight:400">only a super admin can change these</span>'}</h3>
        ${sw('ckOn', 'Career tools', s.on)}
        <p class="small muted">OFF hides the tools, the job tracker, credits and membership from customers. Admins can still open them.</p>
        <h4>Credits</h4>
        <div class="grid2">${num('ckFree', 'Free credits for a new account', s.freeCredits, 0, 1000)}${num('ckCover', 'Cover letter', s.costs.cover, 0, 100, 'credits per use')}${num('ckLinkedin', 'LinkedIn profile', s.costs.linkedin, 0, 100, 'credits per use')}
          ${num('ckEmail', 'HR email', s.costs.email, 0, 100, 'credits per use')}${num('ckInterview', 'Interview pack', s.costs.interview, 0, 100, 'credits per use')}${num('ckSkills', 'Skill-up plan', s.costs.skills, 0, 100, 'credits per use')}${num('ckCourse', 'A full course in Education', s.course.credits, 0, 1000, 'first 3 lessons are free')}${num('ckAts', 'ATS check', s.costs.ats, 0, 100, '0 = free')}</div>
        <p class="small muted">The job tracker and the interview question bank are always free.</p>
        <h4>What customers can buy</h4>
        ${sw('ckPackOn', 'Credit pack', s.pack.on)}
        <div class="grid2">${num('ckPackCredits', 'Credits in the pack', s.pack.credits, 1, 10000)}${num('ckPackPrice', 'Pack price (₹)', s.pack.price, 1, 100000)}</div>
        ${sw('ckProOn', 'Membership', s.pro.on)}
        <div class="grid2">${num('ckMonth', 'Monthly price (₹)', s.pro.month, 1, 100000, '30 days')}${num('ckYear', 'Yearly price (₹)', s.pro.year, 1, 100000, '365 days')}${num('ckDaily', 'Tool uses a member may make per day', s.memberDaily, 0, 10000, '0 = no limit')}</div>
        <p class="small muted">Members use every tool without credits, download resumes with no daily limit and can download premium templates. Payments are one-time UPI payments: a membership ends on its date unless the customer pays again.</p>
        <h4>Premium templates <span class="muted small" style="font-weight:400">only members can download these</span></h4>
        <div class="prem-list">${d.templates.map((t) => `<label><input type="checkbox" data-prem="${t.id}" ${s.premium.includes(t.id) ? 'checked' : ''} ${isSuper ? '' : 'disabled'}> ${esc(t.name)}</label>`).join('')}</div>
        <p class="small muted">Everyone can still build and preview with a premium template. A resume already paid for stays downloadable.</p>
        <h4>AI writer <span class="badge ${s.aiKeySet && s.aiOn ? 'ok' : 'warn'}">${s.aiKeySet && s.aiOn ? 'on' : 'built-in writer'}</span></h4>
        <p class="small muted">Without a key, the tools use the built-in writer: free, instant and private. With a Claude API key, letters, profiles, emails and interview answers are written by AI (${esc(s.aiModel)}); each use then costs you a small amount on your Claude account, so price your credits to cover it. ${st.aiUses ? `AI was used ${st.aiUses} times in the last 30 days.` : ''}</p>
        ${isSuper ? `<div class="field"><label for="ckKey">Claude API key</label><input id="ckKey" type="password" autocomplete="new-password" placeholder="${s.aiKeySet ? 'Saved. Type to replace' : 'Paste the key from platform.claude.com'}"></div>
          ${s.aiKeySet ? `${sw('ckAiOn', 'Use the AI writer', s.aiOn)}<label class="small" style="display:inline-flex;gap:6px;align-items:center;margin:6px 0"><input type="checkbox" id="ckAiClear" style="width:auto"> Remove the saved key</label>` : ''}
          <div class="error" id="ckErr"></div><button class="btn btn-primary">Save career settings</button>` : ''}
      </form>
      <h3 class="tbl-title">${ui('clock', 18)} Latest activity</h3>
      ${d.recent.length ? `<table><tr><th>When</th><th>User</th><th>Tool</th><th>Credits</th></tr>${d.recent.map((r) => `<tr><td class="small">${esc(fmtDate(r.created_at))}</td><td>${esc(r.name || '(deleted)')}<div class="small muted">${esc(r.email || '')}</div></td><td>${esc(r.label)}${r.ai ? ' <span class="badge ok">AI</span>' : ''}</td><td>${r.credits || '<span class="muted small">free</span>'}</td></tr>`).join('')}</table>` : '<div class="empty">Nobody has used the tools yet.</div>'}`;
  }
  function adminBind(d, redraw) {
    const form = document.getElementById('careerForm');
    if (!form || !form.querySelector('button')) return;
    const n = (id) => +document.getElementById(id).value, ck = (id) => { const el = document.getElementById(id); return el ? el.checked : undefined; };
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (!ck('ckOn') && d.settings.on && !confirm('Switch the career tools OFF?\n\nCustomers will not see the tools, the job tracker, credits or membership until you switch them ON again.')) return;
      try {
        await api('/api/admin/career', { method: 'PUT', body: { on: ck('ckOn'), freeCredits: n('ckFree'),
          costs: { cover: n('ckCover'), linkedin: n('ckLinkedin'), email: n('ckEmail'), interview: n('ckInterview'), skills: n('ckSkills'), ats: n('ckAts') },
          packOn: ck('ckPackOn'), packCredits: n('ckPackCredits'), packPrice: n('ckPackPrice'), proOn: ck('ckProOn'), proMonth: n('ckMonth'), proYear: n('ckYear'), memberDaily: n('ckDaily'), courseCredits: n('ckCourse'),
          premium: [...form.querySelectorAll('[data-prem]:checked')].map((x) => x.dataset.prem),
          aiKey: document.getElementById('ckKey').value, aiOn: ck('ckAiOn'), aiClear: !!ck('ckAiClear') } });
        c.config.career = (await api('/api/config')).career;
        toast('Career settings saved'); redraw();
      } catch (ex) { document.getElementById('ckErr').textContent = ex.message; }
    };
  }

  const g = c.guard;
  return {
    dashboard, homeSection, adminHtml, adminBind,
    routes: [
      [/^#\/tools$/, viewTools],
      [/^#\/tools\/ats(?:\/(\d+))?$/, g(viewAts)],
      [/^#\/tools\/cover(?:\/(\d+))?$/, g(docTool('cover'))],
      [/^#\/tools\/linkedin(?:\/(\d+))?$/, g(docTool('linkedin'))],
      [/^#\/tools\/email(?:\/(\d+))?$/, g(docTool('email'))],
      [/^#\/tools\/interview$/, g(viewInterview)],
      [/^#\/tools\/skills(?:\/(\d+))?$/, g(viewSkills)],
      [/^#\/jobs$/, g(viewJobs)],
      [/^#\/upgrade$/, g(viewUpgrade)],
      [/^#\/buy\/(credits|pro_month|pro_year)$/, g(viewBuy)],
    ],
  };
});
