// Career tools (ATS checker, cover letter, LinkedIn profile, HR emails, interview practice, job tracker),
// credits and membership. Mounted by server/index.js, the same way as server/houseupi.js.
//
// How customers pay for the tools:
//   - Every new account gets free credits. Writing tools cost credits (set in Control panel > Career tools).
//   - A credit pack adds credits. A membership (monthly or yearly, prepaid by UPI) makes every tool unlimited,
//     removes the pass download limit and unlocks premium templates.
//   - The job tracker, the interview question bank and (by default) the ATS check are free: they bring people back.
const { db } = require('./db');
const W = require('./career-write');
const ai = require('./ai');
const sec = require('./security');

// ---------- tables ----------
db.exec(`
  CREATE TABLE IF NOT EXISTS career_docs (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind       TEXT NOT NULL,                       -- ats | cover | linkedin | email | interview
    title      TEXT NOT NULL,
    resume_id  INTEGER REFERENCES resumes(id) ON DELETE SET NULL,
    input      TEXT NOT NULL DEFAULT '{}',
    output     TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS career_docs_user ON career_docs(user_id, kind);
  CREATE TABLE IF NOT EXISTS jobs (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    company    TEXT NOT NULL,
    role       TEXT NOT NULL DEFAULT '',
    location   TEXT NOT NULL DEFAULT '',
    link       TEXT NOT NULL DEFAULT '',
    salary     TEXT NOT NULL DEFAULT '',
    status     TEXT NOT NULL DEFAULT 'wishlist',    -- wishlist | applied | interview | offer | rejected
    applied_on TEXT,                                -- YYYY-MM-DD
    follow_up  TEXT,                                -- YYYY-MM-DD: remind me on this day
    notes      TEXT NOT NULL DEFAULT '',
    resume_id  INTEGER REFERENCES resumes(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS jobs_user ON jobs(user_id);
  CREATE TABLE IF NOT EXISTS interview_answers (
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    qid        TEXT NOT NULL,
    answer     TEXT NOT NULL DEFAULT '',
    confident  INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (user_id, qid)
  );
  -- Every change to a credit balance, so a customer's balance can always be explained.
  CREATE TABLE IF NOT EXISTS credit_ledger (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    delta      INTEGER NOT NULL,
    reason     TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  -- One row per tool use, for the admin's usage view and the members' daily fair-use limit.
  CREATE TABLE IF NOT EXISTS tool_usage (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    INTEGER REFERENCES users(id) ON DELETE CASCADE,
    tool       TEXT NOT NULL,
    credits    INTEGER NOT NULL DEFAULT 0,
    ai         INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS tool_usage_time ON tool_usage(created_at);
`);
{
  const cols = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
  // credits NULL = the free sign-up credits have not been given yet (given on first use, also to older accounts).
  if (!cols.includes('credits')) db.exec('ALTER TABLE users ADD COLUMN credits INTEGER');
  if (!cols.includes('member_until')) db.exec('ALTER TABLE users ADD COLUMN member_until TEXT');
}

// ---------- settings (super admin: Control panel > Career tools) ----------
const DEFAULTS = {
  career_on: '1',
  free_credits: '10',
  cost_ats: '0', cost_cover: '2', cost_linkedin: '2', cost_email: '1', cost_interview: '2', cost_skills: '2',
  pack_on: '1', pack_credits: '50', pack_price: '49',
  pro_on: '1', pro_month_price: '149', pro_year_price: '999',
  course_credits: '5',            // credits to open a whole course in Education (its first lessons are free)
  member_daily: '100',            // tool uses a member may make per day (fair use)
  premium_tpls: '',               // template ids only members can download, comma separated
  ai_on: '1', ai_key: process.env.ANTHROPIC_API_KEY || '',
};
const TOOLS = { ats: 'ATS check', cover: 'Cover letter', linkedin: 'LinkedIn profile', email: 'HR email', interview: 'Interview pack', skills: 'Skill-up plan' };
const PLANS = { credits: 'Credit pack', pro_month: 'Monthly membership', pro_year: 'Yearly membership' };
const MEMBER_DAYS = { pro_month: 30, pro_year: 365 };
function raw() {
  const out = { ...DEFAULTS };
  for (const r of db.prepare('SELECT key, value FROM settings').all()) if (r.key in out) out[r.key] = r.value;
  return out;
}
function cfg() {
  const s = raw();
  return {
    on: s.career_on !== '0', freeCredits: +s.free_credits,
    costs: { ats: +s.cost_ats, cover: +s.cost_cover, linkedin: +s.cost_linkedin, email: +s.cost_email, interview: +s.cost_interview, skills: +s.cost_skills },
    pack: { on: s.pack_on !== '0', credits: +s.pack_credits, price: +s.pack_price },
    pro: { on: s.pro_on !== '0', month: +s.pro_month_price, year: +s.pro_year_price },
    course: { credits: +s.course_credits, free: 3 },
    memberDaily: +s.member_daily,
    premium: s.premium_tpls.split(',').map((x) => x.trim()).filter(Boolean),
    ai: s.ai_on !== '0' && !!s.ai_key,
  };
}
ai.configure(() => { const s = raw(); return s.ai_on !== '0' ? s.ai_key : ''; });
// What every visitor may know (prices and switches; never the AI key).
const publicCfg = () => { const { memberDaily, ...c } = cfg(); return c; };

// ---------- membership and credits ----------
const nowSql = () => new Date().toISOString().slice(0, 19).replace('T', ' ');
const isAdminRole = (role) => role === 'admin' || role === 'superadmin';
const memberActive = (u) => !!(u && (isAdminRole(u.role) || (u.member_until && u.member_until > nowSql())));
const isPremium = (tplId) => cfg().premium.includes(tplId);
function extendMember(userId, days) {
  db.prepare(`UPDATE users SET member_until = datetime(
    CASE WHEN member_until > datetime('now') THEN member_until ELSE datetime('now') END, '+' || ? || ' days') WHERE id = ?`).run(days, userId);
}
function addCredits(userId, delta, reason) {
  balance(db.prepare('SELECT * FROM users WHERE id = ?').get(userId));       // makes sure the free credits were given first
  db.prepare('UPDATE users SET credits = MAX(0, COALESCE(credits, 0) + ?) WHERE id = ?').run(delta, userId);
  db.prepare('INSERT INTO credit_ledger (user_id, delta, reason) VALUES (?, ?, ?)').run(userId, delta, String(reason).slice(0, 120));
}
// The user's credits. The first look gives the free sign-up credits.
function balance(u) {
  if (!u) return 0;
  if (u.credits == null) {
    const free = Math.max(0, cfg().freeCredits);
    db.prepare('UPDATE users SET credits = ? WHERE id = ? AND credits IS NULL').run(free, u.id);
    if (free) db.prepare('INSERT INTO credit_ledger (user_id, delta, reason) VALUES (?, ?, ?)').run(u.id, free, 'Free credits for new accounts');
    u.credits = free;
  }
  return u.credits;
}
// Plans sold through the normal UPI payment flow (see PLAN_IDS in index.js).
const planPrice = (plan) => { const c = cfg(); return plan === 'credits' ? c.pack.price : plan === 'pro_month' ? c.pro.month : c.pro.year; };
const planOnSale = (plan) => { const c = cfg(); return c.on && (plan === 'credits' ? c.pack.on : c.pro.on); };
const planLabel = (plan) => (plan === 'credits' ? `${cfg().pack.credits} credits` : PLANS[plan] || plan);
// A confirmed payment for one of these plans.
function grant(p) {
  if (p.plan === 'credits') addCredits(p.user_id, cfg().pack.credits, `Bought a credit pack (${p.order_code || p.code || 'order'})`);
  else if (MEMBER_DAYS[p.plan]) extendMember(p.user_id, MEMBER_DAYS[p.plan]);
}

function mount(app, d) {
  const { auth, adminOnly, superOnly, templates, resumePdfText } = d;
  const tplInfo = (id) => { const t = templates().TEMPLATES.find((x) => x.id === id); return t ? { ats: !!t.ats, name: t.name } : {}; };
  const str = (v, n) => String(v ?? '').trim().slice(0, n);
  const hourly = sec.limiter({ windowMs: 60 * 60000, max: 60 });

  // Tools switched OFF by the super admin: only admins can use them.
  const toolsOn = (req, res, next) => (cfg().on || isAdminRole(req.user.role) ? next() : res.status(403).json({ error: 'The career tools are switched off right now.', toolsOff: true }));
  const myResume = (req, id) => db.prepare('SELECT * FROM resumes WHERE id = ? AND user_id = ?').get(id, req.user.id);
  const resumeData = (r) => sec.cleanResumeData(JSON.parse(r.data || '{}'));

  // Can this user run the tool now? Members and admins: free (with a daily fair-use cap). Others: credits.
  function check(user, tool) {
    const c = cfg(), cost = c.costs[tool] || 0;
    if (!hourly.hit(String(user.id)).ok) return { ok: false, status: 429, error: 'You are going very fast. Please try again in a little while.' };
    if (memberActive(user)) {
      if (!isAdminRole(user.role) && c.memberDaily) {
        const used = db.prepare("SELECT COUNT(*) AS c FROM tool_usage WHERE user_id = ? AND created_at > datetime('now', '-1 day')").get(user.id).c;
        if (used >= c.memberDaily) return { ok: false, status: 429, error: `You have used the tools ${c.memberDaily} times in 24 hours. Please come back tomorrow.` };
      }
      return { ok: true, cost: 0, member: true };
    }
    const have = balance(user);
    if (cost > have) return { ok: false, status: 402, needCredits: true, cost, credits: have, error: `This needs ${cost} credit${cost === 1 ? '' : 's'} and you have ${have}. Get more credits or become a member for unlimited use.` };
    return { ok: true, cost };
  }
  function charge(user, tool, pay, usedAi) {
    if (pay.cost) addCredits(user.id, -pay.cost, TOOLS[tool]);
    db.prepare('INSERT INTO tool_usage (user_id, tool, credits, ai) VALUES (?, ?, ?, ?)').run(user.id, tool, pay.cost || 0, usedAi ? 1 : 0);
    return db.prepare('SELECT credits FROM users WHERE id = ?').get(user.id).credits;
  }
  const deny = (res, p) => res.status(p.status).json({ error: p.error, ...(p.needCredits && { needCredits: true, cost: p.cost, credits: p.credits }) });

  // A user keeps the newest 60 documents; older ones are removed.
  function saveDoc(userId, kind, title, resumeId, input, output) {
    const id = db.prepare('INSERT INTO career_docs (user_id, kind, title, resume_id, input, output) VALUES (?, ?, ?, ?, ?, ?)')
      .run(userId, kind, str(title, 120) || TOOLS[kind], resumeId || null, JSON.stringify(input), JSON.stringify(output)).lastInsertRowid;
    db.prepare('DELETE FROM career_docs WHERE user_id = ? AND id NOT IN (SELECT id FROM career_docs WHERE user_id = ? ORDER BY id DESC LIMIT 60)').run(userId, userId);
    return Number(id);
  }
  const docRow = (r, full) => ({ id: r.id, kind: r.kind, title: r.title, resumeId: r.resume_id, createdAt: r.created_at, updatedAt: r.updated_at,
    ...(full && { input: JSON.parse(r.input || '{}'), output: JSON.parse(r.output || '{}') }) });
  // What the AI writer is told about the person: work history only. No phone, email, address, date of birth or photo.
  const slim = (x) => ({ name: x.fullName, jobTitle: x.jobTitle, city: x.location, summary: x.summary, skills: x.skills, certifications: x.certifications,
    experience: W.helpers.jobs(x).map((e) => ({ role: e.role, company: e.company, start: e.start, end: e.end, achievements: e.details })),
    education: W.helpers.schools(x).map((e) => ({ degree: e.degree, school: e.school, end: e.end })),
    projects: W.helpers.projects(x).map((p) => ({ name: p.name, details: p.details })) });
  const jdOf = (b) => str(b.jd, 6000);

  // ---------- summary for the career hub ----------
  app.get('/api/career/summary', auth, (req, res) => {
    const u = req.user, c = cfg();
    const one = (sql, ...a) => db.prepare(sql).get(...a).c;
    const resumes = one('SELECT COUNT(*) AS c FROM resumes WHERE user_id = ?', u.id);
    const kinds = Object.fromEntries(db.prepare('SELECT kind, COUNT(*) AS c FROM career_docs WHERE user_id = ? GROUP BY kind').all(u.id).map((r) => [r.kind, r.c]));
    const lastAts = db.prepare("SELECT output FROM career_docs WHERE user_id = ? AND kind = 'ats' ORDER BY id DESC LIMIT 1").get(u.id);
    const jobsBy = Object.fromEntries(db.prepare('SELECT status, COUNT(*) AS c FROM jobs WHERE user_id = ? GROUP BY status').all(u.id).map((r) => [r.status, r.c]));
    const jobsAll = Object.values(jobsBy).reduce((a, b) => a + b, 0);
    const practised = one("SELECT COUNT(*) AS c FROM interview_answers WHERE user_id = ? AND (confident = 1 OR length(answer) > 20)", u.id);
    const day = db.prepare("SELECT date('now', '+5 hours', '+30 minutes') AS d").get().d;
    const followUps = db.prepare(`SELECT id, company, role, status, follow_up FROM jobs WHERE user_id = ? AND follow_up IS NOT NULL AND follow_up <= date(?, '+2 days')
      AND status IN ('wishlist', 'applied', 'interview') ORDER BY follow_up LIMIT 5`).all(u.id, day);
    const atsScore = lastAts ? JSON.parse(lastAts.output).score : null;
    const journey = [
      { key: 'resume', label: 'Build your resume', done: resumes > 0, href: '#/templates', hint: 'Pick a template and fill in your details' },
      { key: 'ats', label: 'Check your ATS score', done: atsScore != null, href: '#/tools/ats', hint: atsScore != null ? `Your last score: ${atsScore}` : 'See how a company\'s software reads your resume' },
      { key: 'cover', label: 'Write a cover letter', done: !!kinds.cover, href: '#/tools/cover', hint: 'A letter for each job, written from your resume' },
      { key: 'linkedin', label: 'Polish your LinkedIn profile', done: !!kinds.linkedin, href: '#/tools/linkedin', hint: 'Headline, About and skills, ready to paste' },
      { key: 'jobs', label: 'Track your applications', done: jobsAll > 0, href: '#/jobs', hint: jobsAll ? `${jobsAll} job${jobsAll === 1 ? '' : 's'} on your board` : 'Add the jobs you applied to' },
      { key: 'skills', label: 'Learn a skill you are missing', done: !!kinds.skills, href: '#/tools/skills', hint: 'A study plan for the job you want' },
      { key: 'interview', label: 'Practise for the interview', done: practised >= 3 || !!kinds.interview, href: '#/tools/interview', hint: practised ? `${practised} question${practised === 1 ? '' : 's'} practised` : 'Common questions with tips' },
    ];
    res.json({
      on: c.on, credits: memberActive(u) ? null : balance(u), member: memberActive(u), memberUntil: memberActive(u) && !isAdminRole(u.role) ? u.member_until : null,
      costs: c.costs, journey, today: day, followUps, atsScore, counts: { resumes, docs: kinds, jobs: jobsBy, jobsAll, practised },
      recent: db.prepare("SELECT * FROM career_docs WHERE user_id = ? AND kind != 'ats' ORDER BY updated_at DESC LIMIT 6").all(u.id).map((r) => docRow(r)),
    });
  });
  app.get('/api/career/credits', auth, (req, res) => {
    res.json({ credits: memberActive(req.user) ? null : balance(req.user), member: memberActive(req.user),
      ledger: db.prepare('SELECT delta, reason, created_at FROM credit_ledger WHERE user_id = ? ORDER BY id DESC LIMIT 40').all(req.user.id) });
  });

  // ---------- ATS check ----------
  app.post('/api/career/ats', auth, toolsOn, (req, res) => {
    const r = myResume(req, req.body.resumeId);
    if (!r) return res.status(400).json({ error: 'Choose a resume to check.' });
    const pay = check(req.user, 'ats'); if (!pay.ok) return deny(res, pay);
    const jd = jdOf(req.body);
    const result = W.atsCheck(resumeData(r), tplInfo(r.template), jd);
    // One saved result per resume: the newest replaces the last one.
    db.prepare("DELETE FROM career_docs WHERE user_id = ? AND kind = 'ats' AND resume_id = ?").run(req.user.id, r.id);
    const id = saveDoc(req.user.id, 'ats', `ATS check – ${r.title}`, r.id, { jd }, result);
    res.json({ id, resumeId: r.id, resumeTitle: r.title, ...result, credits: charge(req.user, 'ats', pay, false) });
  });

  // ---------- writing tools: cover letter, LinkedIn profile, HR email, interview pack ----------
  // Each makes the built-in version first (also the fallback), then lets the AI writer replace the text when it is on.
  async function writeTool(req, res, tool, build, aiTask, merge) {
    const r = myResume(req, req.body.resumeId);
    if (!r) return res.status(400).json({ error: 'Choose a resume first. The tool writes from your resume.' });
    const pay = check(req.user, tool); if (!pay.ok) return deny(res, pay);
    const data = resumeData(r);
    const input = build.input(req.body);
    let out = build.make(data, input), usedAi = false;
    // Charged now, before the (slow) AI call: many requests sent at the same moment cannot all pass the credit check
    // and the members' daily limit first and be charged afterwards.
    const credits = charge(req.user, tool, pay, false);
    const usageId = db.prepare('SELECT MAX(id) AS id FROM tool_usage WHERE user_id = ? AND tool = ?').get(req.user.id, tool).id;
    if (ai.enabled()) {
      const text = await ai.write(aiTask(input), { resume: slim(data), details: input, today: new Date().toDateString() });
      const better = text && merge(out, text, data);
      if (better) { out = better; usedAi = true; db.prepare('UPDATE tool_usage SET ai = 1 WHERE id = ?').run(usageId); }
    }
    const { title, ...output } = out;
    const id = saveDoc(req.user.id, tool, title, r.id, input, output);
    res.json({ id, kind: tool, title, resumeId: r.id, output, ai: usedAi, credits });
  }
  const wrap = (fn) => (req, res, next) => fn(req, res).catch(next);

  app.post('/api/career/cover', auth, toolsOn, wrap((req, res) => writeTool(req, res, 'cover', {
    input: (b) => ({ company: str(b.company, 100), role: str(b.role, 100), manager: str(b.manager, 80), tone: W.TONES.includes(b.tone) ? b.tone : 'professional', jd: jdOf(b), extra: str(b.extra, 600) }),
    make: (data, f) => W.coverLetter(data, f),
  }, (f) => `Write a cover letter for the job in "details" (tone: ${f.tone}). 250 to 320 words, 3 or 4 short paragraphs. Start with the greeting line ("Dear ...,") and end with the sign-off and the person's name. Do not write an address block or a date: those are added separately. If "details.extra" is given, work it in naturally.`,
  (out, text, data) => {
    // Keep our own header (name, contact, date, company); the AI wrote from the greeting to the sign-off.
    const head = out.text.split(/\nDear /)[0];
    return /^Dear\b/m.test(text) ? { ...out, text: `${head}\n${text.slice(text.search(/^Dear\b/m))}` } : null;
  })));

  app.post('/api/career/linkedin', auth, toolsOn, wrap((req, res) => writeTool(req, res, 'linkedin', {
    input: (b) => ({ targetRole: str(b.targetRole, 100), jd: jdOf(b) }),
    make: (data, f) => W.linkedin(data, f),
  }, () => `Write LinkedIn profile text for this person, aimed at "details.targetRole" if given. Use exactly these four headings, each on its own line in capitals, in this order: "HEADLINE (pick one)" with 3 numbered options under 200 characters each; "ABOUT" in first person, 120 to 180 words; "EXPERIENCE" with each job as a title line followed by bullet points starting with "• "; "SKILLS TO ADD" as one comma-separated line of up to 20 skills.`,
  (out, text) => (/^HEADLINE/m.test(text) && /^ABOUT/m.test(text) ? { ...out, text, headlines: undefined, about: undefined, experience: undefined } : null))));

  app.get('/api/career/email-types', auth, (req, res) => res.json(W.emailTypes()));
  app.post('/api/career/email', auth, toolsOn, wrap((req, res) => writeTool(req, res, 'email', {
    input: (b) => ({ type: W.EMAIL_IDS.includes(b.type) ? b.type : 'apply', company: str(b.company, 100), role: str(b.role, 100), recipient: str(b.recipient, 80),
      date: str(b.date, 40), amount: str(b.amount, 40), note: str(b.note, 300), source: str(b.source, 60), tone: b.tone === 'friendly' ? 'friendly' : 'professional' }),
    make: (data, f) => W.hrEmail(data, f),
  }, (f) => `Write this email: ${W.emailTypes().find((t) => t.id === f.type).label} (${f.tone} tone). Under 160 words. The first line must be "Subject: " followed by the subject. Then a blank line, then the email from the greeting to the sign-off with the person's name.`,
  (out, text) => {
    const m = text.match(/^Subject:\s*(.+)\n+([\s\S]+)$/);
    return m ? { ...out, subject: m[1].trim().slice(0, 200), body: m[2].trim(), text } : null;
  })));

  // ---------- interview practice ----------
  // The question bank is free. Saved answers come back with it.
  app.get('/api/career/interview', auth, toolsOn, (req, res) => {
    const r = req.query.resumeId ? myResume(req, req.query.resumeId) : db.prepare('SELECT * FROM resumes WHERE user_id = ? ORDER BY updated_at DESC LIMIT 1').get(req.user.id);
    const bank = W.interviewBank(r ? resumeData(r) : {}, str(req.query.role, 100));
    const packs = db.prepare("SELECT * FROM career_docs WHERE user_id = ? AND kind = 'interview' ORDER BY id DESC LIMIT 5").all(req.user.id).map((x) => docRow(x, true));
    const saved = Object.fromEntries(db.prepare('SELECT qid, answer, confident FROM interview_answers WHERE user_id = ?').all(req.user.id).map((a) => [a.qid, { answer: a.answer, confident: !!a.confident }]));
    res.json({ ...bank, resumeId: r ? r.id : null, packs, saved });
  });
  app.put('/api/career/interview/answer', auth, toolsOn, (req, res) => {
    const id = str(req.body.qid, 12);
    if (!/^[a-f0-9]{12}$/.test(id)) return res.status(400).json({ error: 'Unknown question.' });
    if (db.prepare('SELECT COUNT(*) AS c FROM interview_answers WHERE user_id = ?').get(req.user.id).c >= 300
      && !db.prepare('SELECT 1 FROM interview_answers WHERE user_id = ? AND qid = ?').get(req.user.id, id)) return res.status(400).json({ error: 'You have saved the most answers we can keep (300).' });
    db.prepare(`INSERT INTO interview_answers (user_id, qid, answer, confident) VALUES (?, ?, ?, ?)
      ON CONFLICT(user_id, qid) DO UPDATE SET answer = excluded.answer, confident = excluded.confident, updated_at = datetime('now')`)
      .run(req.user.id, id, String(req.body.answer ?? '').slice(0, 3000), req.body.confident ? 1 : 0);
    res.json({ ok: true });
  });
  app.post('/api/career/interview/pack', auth, toolsOn, wrap((req, res) => writeTool(req, res, 'interview', {
    input: (b) => ({ role: str(b.role, 100), company: str(b.company, 100), jd: jdOf(b) }),
    make: (data, f) => W.interviewPack(data, f),
  }, () => `Write 8 interview questions this person is likely to be asked for the job in "details", based on their own resume, each with a strong answer they could give (60 to 110 words, first person, using only facts from the resume) and one short tip. Format every question exactly as three lines starting with "Q: ", "A: " and "TIP: ", with a blank line between questions.`,
  (out, text) => {
    const qs = [...text.matchAll(/Q:\s*(.+)\nA:\s*([\s\S]+?)\nTIP:\s*(.+)/g)].map((m) => ({ id: W.qid(m[1].trim()), cat: 'personal', q: m[1].trim().slice(0, 300), answer: m[2].trim().slice(0, 1500), tip: m[3].trim().slice(0, 300) }));
    return qs.length >= 4 ? { ...out, questions: qs } : null;
  })));

  // ---------- skill-up plan ----------
  // The skills the person is missing for the job they want, each with what to learn, a practice project and a study
  // plan. The customer ticks the steps off; the ticks are saved with the plan (PUT /api/career/docs/:id).
  app.post('/api/career/skills', auth, toolsOn, wrap((req, res) => writeTool(req, res, 'skills', {
    input: (b) => ({ goal: str(b.goal, 6000) }),
    make: (data, f) => W.skillPlan(data, f),
  }, () => `"details.goal" is what this person wrote, in their own words, about the job or growth they want; it may also be a pasted job advert, or empty (then plan their next step up from the resume). Understand what they mean, even when it is short, informal or not in perfect English. Then choose the 5 or 6 skills that will help them most, judged against their resume: skills they are missing, and skills they have that should go to an advanced level (for an experienced person or someone aiming at a senior role, at least half should be advanced). Suit the skills to the job: for non-technical jobs choose non-technical skills. First line: "ROLE: " the job they are aiming at, in 2 to 5 words. Then for each skill exactly these seven lines: "SKILL: " the name; "LEVEL: " Start or Advanced; "WHY: " one sentence on why it matters for this person and this job; "LEARN: " four topics to study, in order, separated by "; "; "PROJECT: " one practice project they can finish in a week or two, connected to their own background (a demanding one for Advanced); "RESUME: " one resume bullet they can honestly add after the project; "QUESTION: " one interview question on this skill at that level. Put a blank line between skills.`,
  (out, text) => {
    const list = W.parseSkillPlan(text), role = W.parseSkillRole(text) || out.role;
    return list.length >= 3 ? { ...out, role, title: `Skill-up plan – ${role}`, skills: list, plan: W.studyWeeks(list, out.hours) } : null;
  })));

  // ---------- saved documents ----------
  app.get('/api/career/docs', auth, (req, res) => {
    const kind = TOOLS[req.query.kind] ? req.query.kind : null;
    res.json(db.prepare(`SELECT * FROM career_docs WHERE user_id = ? AND ${kind ? 'kind = ?' : "kind != 'ats'"} ORDER BY updated_at DESC LIMIT 60`).all(...(kind ? [req.user.id, kind] : [req.user.id])).map((r) => docRow(r)));
  });
  const myDoc = (req) => db.prepare('SELECT * FROM career_docs WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id);
  app.get('/api/career/docs/:id', auth, (req, res) => { const r = myDoc(req); return r ? res.json(docRow(r, true)) : res.status(404).json({ error: 'Document not found.' }); });
  // Saving the customer's own edits to the text (and the title).
  app.put('/api/career/docs/:id', auth, (req, res) => {
    const r = myDoc(req); if (!r) return res.status(404).json({ error: 'Document not found.' });
    const out = JSON.parse(r.output || '{}');
    if (typeof req.body.text === 'string') out.text = req.body.text.slice(0, 20000);
    if (typeof req.body.subject === 'string') out.subject = req.body.subject.slice(0, 200);
    // Steps ticked off in a skill-up plan: "<skill id>:<step number>".
    if (Array.isArray(req.body.done)) out.done = [...new Set(req.body.done.filter((x) => typeof x === 'string' && /^[a-f0-9]{12}:[0-3]$/.test(x)))].slice(0, 40);
    db.prepare("UPDATE career_docs SET title = ?, output = ?, updated_at = datetime('now') WHERE id = ?").run(str(req.body.title ?? r.title, 120) || r.title, JSON.stringify(out), r.id);
    res.json({ ok: true });
  });
  app.delete('/api/career/docs/:id', auth, (req, res) => { db.prepare('DELETE FROM career_docs WHERE id = ? AND user_id = ?').run(req.params.id, req.user.id); res.json({ ok: true }); });
  // A letter or email as a PDF (plain A4 page, real text).
  const pdfLimit = sec.limiter({ windowMs: 60 * 60000, max: 20 });
  let pdfNow = 0;
  app.get('/api/career/docs/:id/pdf', auth, async (req, res, next) => {
    try {
      const r = myDoc(req); if (!r) return res.status(404).json({ error: 'Document not found.' });
      if (!pdfLimit.hit(String(req.user.id)).ok) return res.status(429).json({ error: 'Too many PDFs this hour. Please try again later.' });
      if (pdfNow >= 2) return res.set('Retry-After', '5').status(503).json({ error: 'Many PDFs are being made right now. Please try again in a few seconds.' });
      pdfNow++;
      let pdf;
      try { pdf = await resumePdfText(String(JSON.parse(r.output || '{}').text || '')); } finally { pdfNow--; }
      res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${(r.title.replace(/[^\w]+/g, '_').replace(/^_|_$/g, '') || 'document')}.pdf"` });
      res.send(Buffer.from(pdf));
    } catch (e) { next(e); }
  });

  // ---------- job tracker (free) ----------
  const STATUSES = ['wishlist', 'applied', 'interview', 'offer', 'rejected'];
  const dateOrNull = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? v : null);
  const jobRow = (j) => ({ id: j.id, company: j.company, role: j.role, location: j.location, link: j.link, salary: j.salary, status: j.status,
    appliedOn: j.applied_on, followUp: j.follow_up, notes: j.notes, resumeId: j.resume_id, updatedAt: j.updated_at, createdAt: j.created_at });
  function jobFields(b, old = {}) {
    const link = b.link === undefined ? old.link || '' : str(b.link, 500);
    return {
      company: b.company === undefined ? old.company : str(b.company, 100),
      role: b.role === undefined ? old.role || '' : str(b.role, 100),
      location: b.location === undefined ? old.location || '' : str(b.location, 100),
      link: link && !/^https?:\/\//i.test(link) ? 'https://' + link : link,
      salary: b.salary === undefined ? old.salary || '' : str(b.salary, 60),
      status: STATUSES.includes(b.status) ? b.status : old.status || 'wishlist',
      applied_on: b.appliedOn === undefined ? old.applied_on || null : dateOrNull(b.appliedOn),
      follow_up: b.followUp === undefined ? old.follow_up || null : dateOrNull(b.followUp),
      notes: b.notes === undefined ? old.notes || '' : String(b.notes ?? '').slice(0, 3000),
      resume_id: b.resumeId === undefined ? old.resume_id || null : (Number.isInteger(+b.resumeId) && +b.resumeId > 0 ? +b.resumeId : null),
    };
  }
  app.get('/api/jobs', auth, toolsOn, (req, res) => res.json(db.prepare('SELECT * FROM jobs WHERE user_id = ? ORDER BY updated_at DESC').all(req.user.id).map(jobRow)));
  app.post('/api/jobs', auth, toolsOn, (req, res) => {
    if (db.prepare('SELECT COUNT(*) AS c FROM jobs WHERE user_id = ?').get(req.user.id).c >= 300) return res.status(400).json({ error: 'You can track up to 300 jobs. Delete old ones to add more.' });
    const f = jobFields(req.body || {});
    if (!f.company) return res.status(400).json({ error: 'Enter the company name.' });
    if (f.resume_id && !myResume(req, f.resume_id)) f.resume_id = null;
    // Moving straight to "Applied" without a date: today (India time).
    if (f.status !== 'wishlist' && !f.applied_on) f.applied_on = db.prepare("SELECT date('now', '+5 hours', '+30 minutes') AS d").get().d;
    const id = db.prepare(`INSERT INTO jobs (user_id, company, role, location, link, salary, status, applied_on, follow_up, notes, resume_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(req.user.id, f.company, f.role, f.location, f.link, f.salary, f.status, f.applied_on, f.follow_up, f.notes, f.resume_id).lastInsertRowid;
    res.json(jobRow(db.prepare('SELECT * FROM jobs WHERE id = ?').get(id)));
  });
  app.put('/api/jobs/:id', auth, toolsOn, (req, res) => {
    const old = db.prepare('SELECT * FROM jobs WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id);
    if (!old) return res.status(404).json({ error: 'Job not found.' });
    const f = jobFields(req.body || {}, old);
    if (!f.company) return res.status(400).json({ error: 'Enter the company name.' });
    if (f.resume_id && !myResume(req, f.resume_id)) f.resume_id = null;
    if (old.status === 'wishlist' && f.status !== 'wishlist' && !f.applied_on) f.applied_on = db.prepare("SELECT date('now', '+5 hours', '+30 minutes') AS d").get().d;
    db.prepare(`UPDATE jobs SET company = ?, role = ?, location = ?, link = ?, salary = ?, status = ?, applied_on = ?, follow_up = ?, notes = ?, resume_id = ?, updated_at = datetime('now') WHERE id = ?`)
      .run(f.company, f.role, f.location, f.link, f.salary, f.status, f.applied_on, f.follow_up, f.notes, f.resume_id, old.id);
    res.json(jobRow(db.prepare('SELECT * FROM jobs WHERE id = ?').get(old.id)));
  });
  app.delete('/api/jobs/:id', auth, toolsOn, (req, res) => { db.prepare('DELETE FROM jobs WHERE id = ? AND user_id = ?').run(req.params.id, req.user.id); res.json({ ok: true }); });

  // ---------- admin ----------
  // Usage and money from the tools, for every admin. The settings themselves are returned too (the AI key never is).
  app.get('/api/admin/career', auth, adminOnly, (req, res) => {
    const one = (sql) => db.prepare(sql).get().c;
    const usage = Object.keys(TOOLS).map((tool) => {
      const n = (since) => db.prepare(`SELECT COUNT(*) AS c FROM tool_usage WHERE tool = ? AND created_at > datetime('now', ?)`).get(tool, since).c;
      return { tool, label: TOOLS[tool], today: n('-1 day'), week: n('-7 days'), month: n('-30 days') };
    });
    const s = raw();
    res.json({
      settings: { ...cfg(), aiOn: s.ai_on !== '0', aiKeySet: !!s.ai_key, aiModel: ai.MODEL },
      stats: {
        members: one("SELECT COUNT(*) AS c FROM users WHERE role = 'user' AND member_until > datetime('now')"),
        creditsHeld: one("SELECT COALESCE(SUM(credits), 0) AS c FROM users WHERE role = 'user'"),
        toolRevenue: one("SELECT ROUND(COALESCE(SUM(COALESCE(amount_paise, amount * 100)), 0) / 100.0, 2) AS c FROM payments WHERE status = 'approved' AND plan IN ('credits', 'pro_month', 'pro_year')"),
        activeUsers: one("SELECT COUNT(DISTINCT user_id) AS c FROM tool_usage WHERE created_at > datetime('now', '-7 days')"),
        jobs: one('SELECT COUNT(*) AS c FROM jobs'), docs: one("SELECT COUNT(*) AS c FROM career_docs WHERE kind != 'ats'"),
        aiUses: one("SELECT COUNT(*) AS c FROM tool_usage WHERE ai = 1 AND created_at > datetime('now', '-30 days')"),
      },
      usage,
      recent: db.prepare(`SELECT t.tool, t.credits, t.ai, t.created_at, u.name, u.email FROM tool_usage t LEFT JOIN users u ON u.id = t.user_id ORDER BY t.id DESC LIMIT 40`).all()
        .map((r) => ({ ...r, label: TOOLS[r.tool] || r.tool })),
      templates: templates().TEMPLATES.map((t) => ({ id: t.id, name: t.name })),
    });
  });
  app.put('/api/admin/career', auth, superOnly, (req, res) => {
    const b = req.body || {};
    const int = (v, min, max) => { const n = Number(v); return Number.isInteger(n) && n >= min && n <= max ? n : null; };
    const pairs = [];
    const num = (key, v, min, max, msg) => { if (v === undefined) return true; const n = int(v, min, max); if (n === null) { res.status(400).json({ error: msg }); return false; } pairs.push([key, n]); return true; };
    if (!num('free_credits', b.freeCredits, 0, 1000, 'Free credits must be from 0 to 1000.')) return;
    for (const t of Object.keys(TOOLS)) if (!num('cost_' + t, b.costs && b.costs[t], 0, 100, 'A tool can cost from 0 to 100 credits.')) return;
    if (!num('pack_credits', b.packCredits, 1, 10000, 'The credit pack must hold 1 to 10,000 credits.')) return;
    if (!num('pack_price', b.packPrice, 1, 100000, 'Prices must be whole rupees between 1 and 1,00,000.')) return;
    if (!num('pro_month_price', b.proMonth, 1, 100000, 'Prices must be whole rupees between 1 and 1,00,000.')) return;
    if (!num('pro_year_price', b.proYear, 1, 100000, 'Prices must be whole rupees between 1 and 1,00,000.')) return;
    if (!num('course_credits', b.courseCredits, 0, 1000, 'A course can cost from 0 (free) to 1000 credits.')) return;
    if (!num('member_daily', b.memberDaily, 0, 10000, 'The daily limit for members must be from 0 (no limit) to 10,000.')) return;
    for (const [k, v] of [['career_on', b.on], ['pack_on', b.packOn], ['pro_on', b.proOn], ['ai_on', b.aiOn]]) if (v !== undefined) pairs.push([k, v ? '1' : '0']);
    if (b.premium !== undefined) {
      const ids = new Set(templates().TEMPLATES.map((t) => t.id));
      pairs.push(['premium_tpls', (Array.isArray(b.premium) ? b.premium : []).filter((x) => ids.has(x)).join(',')]);
    }
    // The AI key is a secret: only replaced when a new one is typed, removed with aiClear.
    const key = String(b.aiKey || '').trim();
    if (key && !/^[A-Za-z0-9_-]{20,300}$/.test(key)) return res.status(400).json({ error: 'The API key looks wrong. Copy it again from the Claude Console.' });
    if (key) pairs.push(['ai_key', key]);
    if (b.aiClear) pairs.push(['ai_key', '']);
    const put = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
    for (const [k, v] of pairs) put.run(k, String(v));
    res.json({ ok: true });
  });
  // Give or take credits by hand, and give or end a membership (for example after a cash payment).
  const theUser = (req, res) => { const u = db.prepare("SELECT * FROM users WHERE id = ? AND role = 'user'").get(req.params.id); if (!u) res.status(404).json({ error: 'User not found.' }); return u; };
  app.post('/api/admin/users/:id/credits', auth, adminOnly, (req, res) => {
    const u = theUser(req, res); if (!u) return;
    const n = Number(req.body.amount);
    if (!Number.isInteger(n) || n === 0 || Math.abs(n) > 10000) return res.status(400).json({ error: 'Enter a whole number of credits (for example 20, or -5 to take away).' });
    addCredits(u.id, n, `${n > 0 ? 'Given' : 'Removed'} by ${String(req.user.name || 'an admin').slice(0, 40)}`);
    res.json({ ok: true, credits: db.prepare('SELECT credits FROM users WHERE id = ?').get(u.id).credits });
  });
  app.post('/api/admin/users/:id/member', auth, adminOnly, (req, res) => {
    const u = theUser(req, res); if (!u) return;
    if (req.body.end) db.prepare('UPDATE users SET member_until = NULL WHERE id = ?').run(u.id);
    else { const days = [30, 365].includes(+req.body.days) ? +req.body.days : 30; extendMember(u.id, days); }
    res.json({ ok: true });
  });
}

module.exports = { mount, cfg, publicCfg, memberActive, isPremium, balance, addCredits, planPrice, planOnSale, planLabel, grant, PLANS, PLAN_IDS: Object.keys(PLANS) };
