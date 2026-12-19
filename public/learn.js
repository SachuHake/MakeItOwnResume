// Ownix O Education: English courses and certification courses, taught inside the app.
// Screens: the list of courses, one course (its lessons and progress) and one lesson (read, practise, quiz).
// Loaded before app.js, which hands over its helpers (see "career tools" there).
(window.OwnovaExt = window.OwnovaExt || []).push((c) => {
  const { api, esc, ui, toast, openModal, $app } = c;
  const cfg = () => (c.config.career || { course: {} });
  const on = () => !!cfg().on || c.isAdmin(c.me);
  const member = () => !!(c.me && (c.me.member || c.isAdmin(c.me)));
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const tone = (n) => (n >= 80 ? 'good' : n >= 40 ? 'mid' : 'low');
  const offCard = () => { $app.innerHTML = `<div class="card auth-wrap" style="text-align:center"><h2>Education is switched off right now</h2><p class="muted">Please come back a little later.</p><a class="btn btn-ghost" href="#/dashboard">My resumes</a></div>`; };
  // A short mark and colour for each subject
  const LOOK = { english: ['Aa', '#2563eb', '#dbeafe'], istqb: ['QA', '#7c3aed', '#ede9fe'], playwright: ['PW', '#16a34a', '#dcfce7'], java: ['Jv', '#dc2626', '#fee2e2'], javascript: ['JS', '#ca8a04', '#fef9c3'],
    sql: ['SQL', '#0891b2', '#cffafe'], html: ['</>', '#ea580c', '#ffedd5'], oops: ['{ }', '#db2777', '#fce7f3'], unix: ['$_', '#0f172a', '#e2e8f0'], postman: ['API', '#c2410c', '#ffedd5'], banking: ['₹', '#047857', '#d1fae5'], plc: ['PLC', '#b45309', '#fef3c7'], python: ['Py', '#1d4ed8', '#dbeafe'],
    cad: ['CAD', '#4338ca', '#e0e7ff'], mechanical: ['ME', '#be123c', '#ffe4e6'], mechatronics: ['MX', '#0e7490', '#cffafe'], aws: ['AWS', '#c2410c', '#ffedd5'], devops: ['CI', '#0369a1', '#e0f2fe'], manual: ['MT', '#9333ea', '#f3e8ff'], automation: ['AT', '#0d9488', '#ccfbf1'] };
  // The sections of the Education page, in order: [group, icon, heading, who it is for and what is inside]
  const SECTIONS = [
    ['english', 'users', 'English course', 'For everyone who wants to speak and write English with confidence. Grammar, speaking, emails, interviews, communication skills, confidence and motivation. Choose where you are today and where you want to reach.'],
    ['testing', 'shield', 'Software testing', 'For freshers and testers. Manual testing from the first test case to test leadership, automation with Selenium and Java, the theory interviewers ask (ISTQB), API testing with Postman and Playwright.'],
    ['programming', 'code', 'Programming and IT', 'For students, developers and support engineers. Languages, databases, the web, object-oriented concepts and every Unix command, each with real code.'],
    ['cloud', 'cloud', 'Cloud and DevOps', 'For developers, testers and support engineers moving into cloud and DevOps jobs. AWS from the first account to architecture and cost, and DevOps from Git and Docker to Kubernetes, Terraform and CI/CD pipelines.'],
    ['banking', 'rupee', 'Banking and finance', 'For jobs in banks, NBFCs and fintech companies. How payments work (UPI, NEFT, RTGS, IMPS, cards, NACH) and how a loan moves through an LOS and an LMS.'],
    ['electrical', 'zap', 'Electrical and electronics engineering', 'For electrical, electronics and instrumentation engineers. Industrial automation with PLC and HMI programming, from the first rung to PID, drives and communication.'],
    ['mechanical', 'gear', 'Mechanical engineering', 'For mechanical engineers. Engineering graphics and CAD, the core subjects with worked problems, and mechatronics.'],
  ];
  const mark = (subject, big) => { const [t, fg, bg] = LOOK[subject] || ['?', '#4f46e5', '#eef2ff']; return `<span class="lc-mark ${big ? 'big' : ''}" style="color:${fg};background:${bg}">${esc(t)}</span>`; };
  const levelChip = (l) => `<span class="lv lv-${l.toLowerCase()}">${l}</span>`;

  // ---------- the list of courses ----------
  async function viewLearn() {
    const here = location.hash;
    if (!on()) return offCard();
    const [courses, prog] = await Promise.all([api('/api/learn/catalog'), c.me ? api('/api/learn/progress').catch(() => null) : null]);
    if (location.hash !== here) return;
    const done = new Set(prog ? prog.done : []);
    const free = cfg().course.free, cost = cfg().course.credits;
    const card = (k) => {
      const n = k.lessonIds.filter((id) => done.has(id)).length, pct = Math.round((n / k.lessons) * 100);
      return `<a class="l-card" href="#/learn/${k.id}">
        <div class="lc-top">${mark(k.subject)}<div class="lc-levels">${levelChip(k.levels[0])}${k.levels.length > 1 ? `<span class="lc-arrow">→</span>${levelChip(k.levels[k.levels.length - 1])}` : ''}</div></div>
        <b>${esc(k.title)}</b><p>${esc(k.about)}</p>
        <div class="lc-foot">${n ? `<div class="bar"><i class="${tone(pct)}" style="width:${pct}%"></i></div><span>${n === k.lessons ? `${ui('check', 13)} Finished` : `${n} of ${k.lessons} lessons`}</span>` : `<span>${plural(k.lessons, 'lesson')}</span>`}
          <span class="lc-go">${n === k.lessons ? 'Review' : n ? 'Continue' : 'Start'} →</span></div></a>`;
    };
    // The course the person was last working on, to carry on with one tap.
    const going = c.me ? courses.find((k) => { const n = k.lessonIds.filter((id) => done.has(id)).length; return n > 0 && n < k.lessons; }) : null;
    $app.innerHTML = `
      <section class="tools-hero learn-hero">
        <div class="mesh"><i class="m1"></i><i class="m2"></i></div>
        <div class="th-in">
          <div><div class="eyebrow light">Education</div><h1>Learn here. Grow here.</h1>
            <p>English and job-ready courses, from the first step to an advanced level. Short lessons, a quiz after each one, and a certificate when you finish.</p></div>
          ${c.me ? (going ? `<a class="th-wallet" href="#/learn/${going.id}">${ui('zap', 20)}<b>Continue</b><span>${esc(going.title)}</span></a>` : '')
            : `<div class="th-cta"><a class="btn btn-white btn-lg" href="#/register" data-join>${ui('cap', 18)} Start learning free</a><a class="th-login" href="#/login" data-join>I already have an account</a></div>`}
        </div>
      </section>
      <div class="notice info learn-note">${ui('check', 14)} ${member() ? 'You are a member: every course and every lesson is open.' : cost ? `The first ${free} lessons of every course are free. A full course opens with ${plural(cost, 'credit')}, or everything is open with a membership.` : 'Every course is free.'}</div>
      ${SECTIONS.length > 2 ? `<nav class="learn-jump">${SECTIONS.filter(([g]) => courses.some((k) => k.group === g)).map(([g, ic, h]) => `<a href="#/learn" data-jump="${g}">${ui(ic, 15)} ${h}</a>`).join('')}</nav>` : ''}
      ${SECTIONS.map(([g, ic, h, text]) => { const list = courses.filter((k) => k.group === g); const total = list.reduce((a, k) => a + k.lessons, 0);
        return list.length ? `<section class="learn-sec" id="sec-${g}"><h2 class="sub-h">${ui(ic, 18)} ${h} <span class="count">${g === 'english' ? '24 lessons' : `${plural(list.length, 'course')} · ${total} lessons`}</span></h2>
          <p class="muted learn-sub">${text}</p><div class="l-grid ${list.length === 3 ? 'three' : list.length < 3 ? 'few' : ''}">${list.map(card).join('')}</div></section>` : ''; }).join('')}`;
    $app.querySelectorAll('[data-jump]').forEach((a) => (a.onclick = (e) => { e.preventDefault(); document.getElementById('sec-' + a.dataset.jump).scrollIntoView({ behavior: 'smooth', block: 'start' }); }));
    $app.querySelectorAll('[data-join]').forEach((a) => (a.onclick = () => sessionStorage.setItem('mior_next', '#/learn')));
  }

  // ---------- one course ----------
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
  const busy = (btn, text) => { const old = btn.innerHTML; btn.disabled = true; btn.innerHTML = `<span class="spin"></span> ${text}`; return () => { btn.disabled = false; btn.innerHTML = old; }; };
  // Opening the full course with credits (asked once, with the price shown).
  async function unlock(course, cost, after) {
    try {
      const r = await api(`/api/learn/course/${course}/unlock`, { method: 'POST' });
      if (c.me && r.credits != null) { c.me.credits = r.credits; c.renderNav(); }
      toast('Course opened. Happy learning!'); after();
    } catch (e) {
      if (e.data && e.data.needCredits) {
        const m = openModal(`<div class="need-credits"><div class="nc-badge">${ui('zap', 26)}</div><h2>You need ${plural(e.data.cost, 'credit')}</h2>
          <p class="muted">You have ${plural(e.data.credits, 'credit')} left. Add credits, or become a member and open every course.</p>
          <div class="row" style="justify-content:center"><a class="btn btn-primary" href="#/upgrade">${ui('star', 16)} See credits and membership</a></div></div>`);
        m.querySelector('a').onclick = () => m.close();
      } else toast(e.message, true);
    }
  }
  const unlockBox = (k) => `<div class="card l-unlock">${ui('lock', 22)}<div><b>Open all ${k.lessons.length} lessons</b>
      <span>The first ${k.freeLessons} lessons are free. ${k.group === 'english' ? 'One payment opens all three English courses.' : 'Open the rest of this course once and keep it.'}</span></div>
    <button class="btn btn-primary" data-unlock>${ui('zap', 16)} Open for ${plural(k.cost, 'credit')}</button><a class="btn btn-ghost" href="#/upgrade">Or become a member</a></div>`;

  async function viewCourse(id) {
    const here = location.hash;
    if (!on()) return offCard();
    let k;
    try { k = await api('/api/learn/course/' + id); } catch (e) { $app.innerHTML = `<div class="card auth-wrap"><h2>${esc(e.message)}</h2><a class="btn btn-ghost" href="#/learn">← All courses</a></div>`; return; }
    if (location.hash !== here) return;
    const n = k.lessons.filter((l) => l.done).length, pct = Math.round((n / k.lessons.length) * 100);
    const next = k.lessons.find((l) => !l.done);
    const levels = [...new Set(k.lessons.map((l) => l.level))];
    $app.innerHTML = `
      <div class="row tool-head"><a class="btn btn-ghost btn-sm" href="#/learn">← All courses</a></div>
      <div class="card l-head">
        <div class="ring ${tone(pct)}" style="--p:${pct}"><div><b>${pct}%</b><span>done</span></div></div>
        <div class="lh-txt"><div class="lh-title">${mark(k.subject, true)}<h1>${esc(k.title)}</h1></div>
          <p class="muted">${esc(k.about)}</p>
          <div class="lh-meta"><span>${plural(k.lessons.length, 'lesson')}</span><span>${n} done</span><span>${levels.map(levelChip).join('<span class="lc-arrow">→</span>')}</span></div>
          <div class="row lh-actions">${k.finished ? `<button class="btn btn-primary btn-lg" id="cert">${ui('download', 18)} Download my certificate</button>`
            : next ? `<a class="btn btn-primary btn-lg" href="#/learn/${k.id}/${next.n}" ${next.locked ? 'data-needs-unlock' : ''}>${ui('zap', 18)} ${n ? 'Continue' : 'Start'}: lesson ${next.n}</a>` : ''}</div></div>
      </div>
      ${k.exam ? `<div class="notice info">${ui('shield', 14)} ${esc(k.exam)}</div>` : ''}
      <div class="l-cols">
        <div>${levels.map((lv) => `<h2 class="sub-h">${lv} level</h2><div class="l-list">${k.lessons.filter((l) => l.level === lv).map((l) =>
          `<a class="l-row ${l.done ? 'done' : ''} ${l.locked ? 'locked' : ''} ${next && l.n === next.n ? 'next' : ''}" href="#/learn/${k.id}/${l.n}" ${l.locked ? 'data-needs-unlock' : ''}>
            <span class="l-n">${l.done ? ui('check', 14) : l.locked ? ui('lock', 13) : l.n}</span><span class="l-t">${esc(l.title)}</span>${!k.open && !l.locked ? '<span class="l-free">Free</span>' : ''}</a>`).join('')}</div>`).join('')}</div>
        <aside>
          ${!k.open ? unlockBox(k) : ''}
          <div class="card l-out"><h3>After this course you can</h3><ul class="goods">${k.outcome.map((o) => `<li>${ui('check', 15)} ${esc(o)}</li>`).join('')}</ul></div>
          <div class="card l-out"><h3>How it works</h3><ol><li>Read the lesson: short and clear.</li><li>Do the practice task.</li><li>Pass the 3-question quiz to finish the lesson.</li><li>Finish every lesson and download your certificate.</li></ol></div>
        </aside>
      </div>`;
    const go = () => unlock(k.id, k.cost, () => viewCourse(id));
    $app.querySelectorAll('[data-unlock]').forEach((b) => (b.onclick = go));
    // A locked lesson: explain and offer to open the course, instead of a dead link.
    $app.querySelectorAll('[data-needs-unlock]').forEach((a) => (a.onclick = (e) => { e.preventDefault(); document.querySelector('.l-unlock').scrollIntoView({ behavior: 'smooth', block: 'center' }); document.querySelector('.l-unlock').classList.add('flash'); }));
    const cert = document.getElementById('cert');
    if (cert) cert.onclick = async () => {
      const stop = busy(cert, 'Preparing…');
      try { await download(`/api/learn/course/${k.id}/certificate`, `Ownix-O_certificate_${k.id}.pdf`); toast('Certificate downloaded'); } catch (e) { toast(e.message, true); }
      stop();
    };
  }

  // ---------- one lesson ----------
  const canSpeak = () => 'speechSynthesis' in window && typeof SpeechSynthesisUtterance === 'function';
  async function viewLesson(id, num) {
    const here = location.hash;
    if (!on()) return offCard();
    let l;
    try { l = await api(`/api/learn/course/${id}/${num}`); }
    catch (e) { if (e.data && e.data.needUnlock) { location.hash = '#/learn/' + id; return; } $app.innerHTML = `<div class="card auth-wrap"><h2>${esc(e.message)}</h2><a class="btn btn-ghost" href="#/learn/${esc(id)}">← Back to the course</a></div>`; return; }
    if (location.hash !== here) return;
    if (canSpeak()) speechSynthesis.cancel();
    const english = l.course.group === 'english';
    const pick = l.quiz.map((q) => (l.done ? q.answer : null));
    const nextBtn = () => (l.next ? `<a class="btn btn-primary btn-lg" href="${l.next.locked ? `#/learn/${id}` : `#/learn/${id}/${l.next.n}`}">Next: ${esc(l.next.title)} →</a>` : `<a class="btn btn-primary btn-lg" href="#/learn/${id}">${ui('star', 18)} Course finished: see my certificate</a>`);
    $app.innerHTML = `
      <div class="lesson">
        <div class="row tool-head"><a class="btn btn-ghost btn-sm" href="#/learn/${id}">← ${esc(l.course.title)}</a><span class="spacer"></span><span class="small muted">Lesson ${l.n} of ${l.course.lessons}</span></div>
        <div class="bar l-bar"><i class="good" style="width:${Math.round((l.n / l.course.lessons) * 100)}%"></i></div>
        <div class="ls-head">${levelChip(l.level)}${l.done ? `<span class="lv lv-done">${ui('check', 12)} Done</span>` : ''}<h1>${esc(l.title)}</h1><p class="ls-intro">${esc(l.intro)}</p></div>
        <div class="card ls-card"><h2>${ui('file', 18)} Learn</h2><ol class="ls-points">${l.points.map((p) => `<li>${esc(p)}</li>`).join('')}</ol></div>
        <div class="card ls-card"><div class="row"><h2>${ui('eye', 18)} Example</h2><span class="spacer"></span>${english && canSpeak() ? `<button class="btn btn-ghost btn-sm" id="speak">${ui('phone', 14)} Listen</button>` : ''}</div><pre class="ls-example${english ? "" : " code"}">${esc(l.example)}</pre></div>
        <div class="card ls-card ls-practice"><h2>${ui('edit', 18)} Your turn</h2><p>${esc(l.practice)}</p></div>
        ${l.ai ? `<div class="card ls-card ls-ask"><h2>${ui('sparkles', 18)} Ask the tutor</h2><p class="small muted" style="margin:0 0 10px">Did not understand something in this lesson? Ask in your own words.</p>
          <form id="askForm" class="row"><input id="askQ" maxlength="500" placeholder="Type your question"><button class="btn btn-primary">Ask</button></form><div id="askOut"></div></div>` : ''}
        <div class="card ls-card ls-quiz" id="quiz"><h2>${ui('check', 18)} Quick quiz</h2><p class="small muted" style="margin:0 0 6px">Get all three right to finish the lesson. You can try as many times as you need.</p>
          ${l.quiz.map((q, i) => `<fieldset class="qz" data-q="${i}"><legend>${i + 1}. ${esc(q.q)}</legend>${q.options.map((o, j) => `<label class="qz-opt ${l.done && j === q.answer ? 'right' : ''}"><input type="radio" name="q${i}" value="${j}" ${l.done && j === q.answer ? 'checked' : ''} ${l.done ? 'disabled' : ''}><span>${esc(o)}</span></label>`).join('')}<div class="qz-why">${l.done ? esc(q.why) : ''}</div></fieldset>`).join('')}
          <div id="quizEnd">${l.done ? `<div class="ls-pass">${ui('check', 18)} Lesson complete.</div>${nextBtn()}` : `<button class="btn btn-primary btn-lg" id="check">Check my answers</button>`}</div></div>
      </div>`;
    window.scrollTo(0, 0);
    const speak = document.getElementById('speak');
    if (speak) speak.onclick = () => {
      if (speechSynthesis.speaking) { speechSynthesis.cancel(); return; }
      // Read aloud in an Indian English voice, a little slower than normal.
      const u = new SpeechSynthesisUtterance(l.example.replace(/[→>*_#|]/g, ' ')); u.lang = 'en-IN'; u.rate = 0.9; speechSynthesis.speak(u);
    };
    const ask = document.getElementById('askForm');
    if (ask) ask.onsubmit = async (e) => {
      e.preventDefault();
      const out = document.getElementById('askOut'), stop = busy(ask.querySelector('button'), 'Thinking…');
      try { const r = await api(`/api/learn/course/${id}/${num}/ask`, { method: 'POST', body: { question: document.getElementById('askQ').value } }); out.innerHTML = `<div class="ls-answer">${esc(r.answer)}</div>`; }
      catch (ex) { out.innerHTML = `<div class="error">${esc(ex.message)}</div>`; }
      stop();
    };
    const quiz = document.getElementById('quiz');
    quiz.querySelectorAll('input[type=radio]').forEach((r) => (r.onchange = () => { pick[+r.name.slice(1)] = +r.value; const f = r.closest('.qz'); f.classList.remove('bad'); f.querySelectorAll('.qz-opt').forEach((o) => o.classList.remove('wrong')); }));
    const check = document.getElementById('check');
    if (check) check.onclick = async () => {
      if (pick.some((p) => p == null)) { toast('Answer all three questions first.', true); return; }
      const stop = busy(check, 'Checking…');
      try {
        const r = await api(`/api/learn/course/${id}/${num}/check`, { method: 'POST', body: { answers: pick } });
        r.results.forEach((x, i) => {
          const f = quiz.querySelector(`[data-q="${i}"]`), chosen = f.querySelector('input:checked').closest('.qz-opt');
          f.classList.toggle('bad', !x.correct); chosen.classList.toggle('right', x.correct); chosen.classList.toggle('wrong', !x.correct);
          f.querySelector('.qz-why').textContent = x.correct ? x.why : 'Not quite. Read the lesson again and try another answer.';
        });
        if (r.passed) {
          quiz.querySelectorAll('input').forEach((x) => (x.disabled = true));
          document.getElementById('quizEnd').innerHTML = `<div class="ls-pass">${ui('check', 18)} ${r.finished ? 'Course finished. Congratulations!' : 'Lesson complete. Well done!'}</div>${nextBtn()}`;
          toast(r.finished ? 'You finished the course!' : 'Lesson complete');
        } else { stop(); const bad = quiz.querySelector('.qz.bad'); if (bad) bad.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
      } catch (ex) { toast(ex.message, true); stop(); }
    };
  }

  const g = c.guard;
  return { routes: [[/^#\/learn$/, viewLearn], [/^#\/learn\/([a-z-]+)$/, g(viewCourse)], [/^#\/learn\/([a-z-]+)\/(\d+)$/, g(viewLesson)]] };
});
