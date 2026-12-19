// Education: English courses and certification courses, taught inside the app.
// Each lesson is read, practised and closed with a short quiz; a finished course gives a completion certificate (PDF).
// The lessons live in server/courses/*.json (one file per subject). Mounted by server/index.js.
//
// Paying: the first lessons of every course are free. The rest of a course opens with credits (one setting, in
// Control panel > Career tools) or with a membership.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { db } = require('./db');
const career = require('./career');
const ai = require('./ai');
const sec = require('./security');

db.exec(`
  CREATE TABLE IF NOT EXISTS learn_done (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    lesson  TEXT NOT NULL,
    done_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (user_id, lesson)
  );
  CREATE TABLE IF NOT EXISTS learn_unlock (
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    subject    TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (user_id, subject)
  );
`);

// ---------- the courses ----------
const DIR = path.join(__dirname, 'courses');
function subject(id) {
  try {
    const c = JSON.parse(fs.readFileSync(path.join(DIR, id + '.json'), 'utf8'));
    if (!Array.isArray(c.lessons) || !c.lessons.length) throw new Error('no lessons');
    return c;
  } catch (e) { console.error(`[learn] course "${id}" is not available: ${e.message}`); return null; }
}
// English is one set of lessons, offered as three courses by starting and finishing level.
// "subject" is what a customer unlocks: one unlock opens all three English courses.
const COURSES = [];
{
  const en = subject('english');
  if (en) {
    const track = (id, title, levels, about) => COURSES.push({ id, subject: 'english', group: 'english', title, about, outcome: en.outcome, levels,
      lessons: en.lessons.filter((l) => levels.includes(l.level)) });
    track('english-pm', 'English: Primary to Medium', ['Primary', 'Medium'], 'Start from the very first sentence and reach comfortable everyday and office English.');
    track('english-ma', 'English: Medium to Advanced', ['Medium', 'Advanced'], 'You know the basics. Become fluent and confident in interviews, meetings and professional writing.');
    track('english-pa', 'English: Primary to Advanced', ['Primary', 'Medium', 'Advanced'], 'The complete course: from the basics to confident, professional English, step by step.');
  }
  // The job-skill courses, by field. The Education page shows one section per field, in this order.
  const FIELDS = { testing: ['manual', 'automation', 'istqb', 'playwright', 'postman'], programming: ['java', 'python', 'javascript', 'sql', 'html', 'oops', 'unix'],
    cloud: ['aws', 'devops'], banking: ['banking'], electrical: ['plc'], mechanical: ['cad', 'mechanical', 'mechatronics'] };
  for (const [group, ids] of Object.entries(FIELDS)) for (const id of ids) {
    const c = subject(id);
    if (c) COURSES.push({ id, subject: id, group, title: c.title, about: c.about, outcome: c.outcome, exam: c.exam, levels: [...new Set(c.lessons.map((l) => l.level))], lessons: c.lessons });
  }
}
const byId = (id) => COURSES.find((c) => c.id === id);

function mount(app, d) {
  const { auth, certificatePdf, siteUrl } = d;
  const isAdmin = (u) => u.role === 'admin' || u.role === 'superadmin';
  const on = (req, res, next) => (career.cfg().on || isAdmin(req.user) ? next() : res.status(403).json({ error: 'Education is switched off right now.', toolsOff: true }));
  const doneSet = (userId) => new Set(db.prepare('SELECT lesson FROM learn_done WHERE user_id = ?').all(userId).map((r) => r.lesson));
  // The whole course is open to members, admins, people who unlocked the subject, and everyone when the price is 0.
  const open = (user, c) => career.cfg().course.credits === 0 || career.memberActive(user)
    || !!db.prepare('SELECT 1 FROM learn_unlock WHERE user_id = ? AND subject = ?').get(user.id, c.subject);
  const locked = (user, c, n) => n > career.cfg().course.free && !open(user, c);
  const card = (c) => ({ id: c.id, group: c.group, subject: c.subject, title: c.title, about: c.about, levels: c.levels, lessons: c.lessons.length, lessonIds: c.lessons.map((l) => l.id) });

  // The list of courses: public, so visitors see what they can learn before signing up.
  app.get('/api/learn/catalog', (req, res) => res.json(COURSES.map(card)));
  // What this person has finished and opened.
  app.get('/api/learn/progress', auth, (req, res) => res.json({ done: [...doneSet(req.user.id)],
    unlocked: db.prepare('SELECT subject FROM learn_unlock WHERE user_id = ?').all(req.user.id).map((r) => r.subject) }));

  const course = (req, res) => { const c = byId(req.params.course); if (!c) res.status(404).json({ error: 'Course not found.' }); return c; };
  app.get('/api/learn/course/:course', auth, on, (req, res) => {
    const c = course(req, res); if (!c) return;
    const done = doneSet(req.user.id), isOpen = open(req.user, c), cfg = career.cfg().course;
    res.json({ ...card(c), outcome: c.outcome, exam: c.exam || '', open: isOpen, cost: cfg.credits, freeLessons: cfg.free,
      credits: career.memberActive(req.user) ? null : career.balance(req.user),
      lessons: c.lessons.map((l, i) => ({ n: i + 1, id: l.id, title: l.title, level: l.level, done: done.has(l.id), locked: !isOpen && i + 1 > cfg.free })),
      finished: c.lessons.every((l) => done.has(l.id)) });
  });

  // One lesson. The right answers stay on the server until the lesson is passed.
  const lesson = (req, res) => {
    const c = course(req, res); if (!c) return {};
    const n = +req.params.n, l = c.lessons[n - 1];
    if (!Number.isInteger(n) || !l) { res.status(404).json({ error: 'Lesson not found.' }); return {}; }
    if (locked(req.user, c, n)) { res.status(402).json({ error: 'Open the full course to continue.', needUnlock: true, course: c.id }); return {}; }
    return { c, n, l };
  };
  app.get('/api/learn/course/:course/:n(\\d+)', auth, on, (req, res) => {
    const { c, n, l } = lesson(req, res); if (!l) return;
    const done = !!db.prepare('SELECT 1 FROM learn_done WHERE user_id = ? AND lesson = ?').get(req.user.id, l.id);
    res.json({ course: { id: c.id, title: c.title, group: c.group, lessons: c.lessons.length }, n, id: l.id, level: l.level, title: l.title, intro: l.intro, points: l.points,
      example: l.example, practice: l.practice, done,
      quiz: l.quiz.map((q) => ({ q: q.q, options: q.options, ...(done && { answer: q.answer, why: q.why }) })),
      next: c.lessons[n] ? { n: n + 1, title: c.lessons[n].title, locked: locked(req.user, c, n + 1) } : null, ai: ai.enabled() });
  });
  // Checking the quiz. All three right: the lesson is done. A wrong answer is marked, not revealed, so the person thinks again.
  const checks = sec.limiter({ windowMs: 60 * 60000, max: 240 });
  app.post('/api/learn/course/:course/:n(\\d+)/check', auth, on, (req, res) => {
    const { c, n, l } = lesson(req, res); if (!l) return;
    if (!checks.hit(String(req.user.id)).ok) return res.status(429).json({ error: 'You are going very fast. Please take a short break and try again.' });
    const given = Array.isArray(req.body.answers) ? req.body.answers : [];
    const results = l.quiz.map((q, i) => (given[i] === q.answer ? { correct: true, why: q.why } : { correct: false }));
    const passed = results.every((r) => r.correct);
    if (passed) db.prepare('INSERT INTO learn_done (user_id, lesson) VALUES (?, ?) ON CONFLICT(user_id, lesson) DO NOTHING').run(req.user.id, l.id);
    const done = doneSet(req.user.id);
    res.json({ passed, results, finished: passed && c.lessons.every((x) => done.has(x.id)), doneCount: c.lessons.filter((x) => done.has(x.id)).length });
  });

  // Opening the whole course with credits. One payment opens the subject (all three English courses together).
  app.post('/api/learn/course/:course/unlock', auth, on, (req, res) => {
    const c = course(req, res); if (!c) return;
    if (open(req.user, c)) return res.json({ ok: true, credits: career.memberActive(req.user) ? null : career.balance(req.user) });
    const cost = career.cfg().course.credits, have = career.balance(req.user);
    if (cost > have) return res.status(402).json({ error: `This course needs ${cost} credits and you have ${have}.`, needCredits: true, cost, credits: have });
    db.prepare('INSERT INTO learn_unlock (user_id, subject) VALUES (?, ?) ON CONFLICT(user_id, subject) DO NOTHING').run(req.user.id, c.subject);
    career.addCredits(req.user.id, -cost, `Course: ${c.group === 'english' ? 'English' : c.title}`);
    res.json({ ok: true, credits: career.balance(db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id)) });
  });

  // The completion certificate, once every lesson of the course is done.
  const certLimit = sec.limiter({ windowMs: 60 * 60000, max: 30 });
  let certNow = 0;
  app.get('/api/learn/course/:course/certificate', auth, on, async (req, res, next) => {
    try {
      const c = course(req, res); if (!c) return;
      const rows = db.prepare(`SELECT lesson, done_at FROM learn_done WHERE user_id = ?`).all(req.user.id);
      const at = new Map(rows.map((r) => [r.lesson, r.done_at]));
      if (!c.lessons.every((l) => at.has(l.id))) return res.status(400).json({ error: 'Finish every lesson of the course to get the certificate.' });
      if (!certLimit.hit(String(req.user.id)).ok) return res.status(429).json({ error: 'Too many downloads this hour. Please try again later.' });
      if (certNow >= 2) return res.set('Retry-After', '5').status(503).json({ error: 'Many certificates are being made right now. Please try again in a few seconds.' });
      const last = c.lessons.map((l) => at.get(l.id)).sort().pop();
      const date = new Date(last.replace(' ', 'T') + 'Z').toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' });
      const code = 'OWN-' + crypto.createHash('sha256').update(`${req.user.id}|${c.id}|${last}`).digest('hex').slice(0, 10).toUpperCase();
      certNow++;
      let pdf;
      try { pdf = await certificatePdf({ name: req.user.name, course: c.title, date, code, site: siteUrl(req).replace(/^https?:\/\//, '') }); } finally { certNow--; }
      res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="Ownix-O_certificate_${c.id}.pdf"` });
      res.send(Buffer.from(pdf));
    } catch (e) { next(e); }
  });

  // "Ask the tutor": a question about the lesson, answered by the AI writer (only when it is switched on).
  // A few questions a day for everyone, more for members. Nothing about the person is sent, only the lesson and the question.
  const askFree = sec.limiter({ windowMs: 24 * 60 * 60000, max: 5 }), askMember = sec.limiter({ windowMs: 24 * 60 * 60000, max: 40 });
  app.post('/api/learn/course/:course/:n(\\d+)/ask', auth, on, async (req, res, next) => {
    try {
      const { c, l } = lesson(req, res); if (!l) return;
      if (!ai.enabled()) return res.status(400).json({ error: 'The tutor is not available right now.' });
      const question = String(req.body.question ?? '').trim().slice(0, 500);
      if (question.length < 5) return res.status(400).json({ error: 'Type your question first.' });
      const member = career.memberActive(req.user);
      if (!(member ? askMember : askFree).hit(String(req.user.id)).ok) return res.status(429).json({ error: `You have asked ${member ? 40 : 5} questions today. Please come back tomorrow${member ? '' : ', or become a member to ask more'}.` });
      const answer = await ai.write(`You are a patient teacher for the course "${c.title}". Answer the learner's question in "question" about the lesson in "lesson". Simple English, at most 140 words, with one short example. If the question is not about this subject, say in one sentence that you can only help with the course.`,
        { lesson: { title: l.title, level: l.level, points: l.points, example: l.example }, question }, 700);
      if (!answer) return res.status(503).json({ error: 'The tutor could not answer just now. Please try again.' });
      res.json({ answer });
    } catch (e) { next(e); }
  });
}

module.exports = { mount, COURSES };
