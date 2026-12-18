// The built-in engine behind the career tools. Pure functions: resume data in, result out.
// No outside service and no cost per use. server/ai.js can replace the written text when an AI key is set.

// ---------- reading a resume ----------
const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const lines = (s) => String(s ?? '').split(/\r?\n/).map((x) => x.replace(/^[\s•\-–*·]+/, '').trim()).filter(Boolean);
const list = (s) => String(s ?? '').split(/[,\n]/).map((x) => x.trim()).filter(Boolean);
// "React:5, SQL:3" -> [{ name, level }] with the strongest first
function skills(d) {
  return list(d.skills).map((x) => { const m = x.match(/^(.*?):\s*([1-5])$/); return m ? { name: m[1].trim(), level: +m[2] } : { name: x, level: 0 }; })
    .filter((s) => s.name).sort((a, b) => b.level - a.level);
}
const skillNames = (d) => skills(d).map((s) => s.name);
const jobs = (d) => (Array.isArray(d.experience) ? d.experience : []).filter((e) => e && (clean(e.role) || clean(e.company)));
const schools = (d) => (Array.isArray(d.education) ? d.education : []).filter((e) => e && (clean(e.degree) || clean(e.school)));
const projects = (d) => (Array.isArray(d.projects) ? d.projects : []).filter((p) => p && clean(p.name));
const firstName = (d) => clean(d.fullName).split(' ')[0] || '';
const yearOf = (s) => { const m = String(s || '').match(/(19|20)\d{2}/); return m ? +m[0] : null; };
// Whole years of work experience, from the earliest start date
function years(d) {
  const starts = jobs(d).map((e) => yearOf(e.start)).filter(Boolean);
  if (!starts.length) return 0;
  return Math.max(0, new Date().getFullYear() - Math.min(...starts));
}
const isFresher = (d) => jobs(d).length === 0;
// Achievement lines, the ones with numbers first
function achievements(d, max = 3) {
  const all = jobs(d).flatMap((e) => lines(e.details).map((t) => ({ t, company: clean(e.company) })));
  return all.sort((a, b) => (/\d/.test(b.t) ? 1 : 0) - (/\d/.test(a.t) ? 1 : 0)).slice(0, max);
}
function resumeText(d) {
  return [d.fullName, d.jobTitle, d.summary, d.skills, d.certifications, d.languages,
    ...jobs(d).flatMap((e) => [e.role, e.company, e.details]), ...schools(d).flatMap((e) => [e.degree, e.school]),
    ...projects(d).flatMap((p) => [p.name, p.details]), ...(Array.isArray(d.customSections) ? d.customSections : []).flatMap((c) => [c && c.title, c && c.content])]
    .map((x) => String(x ?? '')).join('\n');
}
const joinAnd = (a) => (a.length <= 1 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
const lowerFirst = (s) => (/^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);
const noDot = (s) => s.replace(/[.;,\s]+$/, '');
const today = () => new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' });

// ---------- keywords from a job description ----------
const STOP = new Set(('a an the and or but if then else for to of in on at by with from as is are was were be been being have has had do does did will would can could should may might must shall this that these those it its we our you your they their he she his her who whom which what when where why how not no nor so than too very just also about above after again all any both each few more most other some such only own same into over under out up down off per via etc eg ie '
  + 'job role work working team teams company candidate candidates experience experienced years year month months day days ability able strong good great excellent knowledge skills skill required requirements requirement preferred plus must responsibilities responsibility looking join opportunity position including include includes within across using use used well new high level based related minimum least equivalent degree bachelor bachelors master masters '
  + 'will provide ensure support help make need needs want apply application description salary location time full part benefits india indian lakh lpa ctc immediately immediate joiner joiners notice period client clients customer customers business environment understanding hands various multiple etc good understanding should have').split(/\s+/));
// Terms worth matching even when they appear once (skills and tools across common Indian job families)
const KNOWN = ('javascript typescript python java c++ c# golang rust php ruby kotlin swift scala sql mysql postgresql mongodb redis oracle nosql html css react angular vue node.js nodejs express django flask spring springboot hibernate .net laravel android ios flutter reactnative aws azure gcp docker kubernetes jenkins terraform ansible linux git github gitlab ci/cd devops microservices rest api graphql kafka rabbitmq spark hadoop airflow tableau powerbi excel vba sap salesforce jira confluence agile scrum kanban selenium cypress playwright junit testng postman manual automation testing qa '
  + 'machine learning deep nlp tensorflow pytorch pandas numpy scikit statistics analytics analysis etl datawarehouse snowflake bigquery databricks '
  + 'seo sem ppc google ads facebook instagram linkedin content copywriting branding campaign campaigns email marketing social media crm hubspot canva photoshop illustrator figma sketch ui ux wireframes prototyping '
  + 'sales b2b b2c leadgeneration negotiation prospecting pipeline targets revenue accountmanagement keyaccounts coldcalling upselling '
  + 'accounting tally gst tds taxation audit auditing reconciliation payroll bookkeeping budgeting forecasting financial reporting invoicing accounts payable receivable ifrs sap fico erp '
  + 'recruitment recruiting hiring onboarding sourcing screening hrms compliance appraisal performance employee engagement training '
  + 'autocad solidworks catia ansys matlab plc scada lean sixsigma kaizen procurement logistics supplychain inventory warehouse quality iso production maintenance safety '
  + 'customer service support bpo kpo voice chat escalation troubleshooting ticketing zendesk '
  + 'communication leadership teamwork management stakeholder presentation problemsolving analytical mentoring planning coordination documentation research teaching curriculum lesson').split(/\s+/);
const KNOWN_SET = new Set(KNOWN);
const norm = (w) => w.toLowerCase().replace(/^[^a-z0-9+#.]+|[^a-z0-9+#]+$/g, '');
const stem = (w) => (w.length > 4 ? w.replace(/(ing|ed|es|s)$/, '') : w);

function keywords(jd, max = 24) {
  const words = String(jd || '').split(/[\s,;:()\[\]{}|/\\"“”‘’!?]+/).map(norm).filter((w) => w.length > 1 && !/^\d+$/.test(w));
  const count = new Map();
  const add = (w, n = 1) => count.set(w, (count.get(w) || 0) + n);
  words.forEach((w, i) => {
    if (STOP.has(w)) return;
    const techy = /[+#.]|\d/.test(w) && /[a-z]/.test(w);
    if (KNOWN_SET.has(w) || techy) add(w, 3);
    else if (w.length >= 4) add(w, 1);
    const pair = w + ' ' + (words[i + 1] || '');
    if (words[i + 1] && !STOP.has(words[i + 1]) && KNOWN_SET.has(w) && KNOWN_SET.has(words[i + 1])) add(pair, 4);
  });
  // A plain word must appear twice to count; known skills count from the first mention.
  const picked = [...count.entries()].filter(([w, n]) => n >= 2 && !/^\d/.test(w)).sort((a, b) => b[1] - a[1]).map(([w]) => w);
  // Drop single words already covered by a chosen pair
  const pairs = picked.filter((w) => w.includes(' '));
  return picked.filter((w) => w.includes(' ') || !pairs.some((p) => p.split(' ').includes(w))).slice(0, max);
}
function matchKeywords(d, jd) {
  const kws = keywords(jd);
  const text = ' ' + resumeText(d).toLowerCase().replace(/[^a-z0-9+#.]+/g, ' ') + ' ';
  const stems = new Set(text.split(' ').map(stem));
  const has = (k) => k.split(' ').every((w) => text.includes(' ' + w + ' ') || stems.has(stem(w)));
  const matched = kws.filter(has), missing = kws.filter((k) => !has(k));
  return { keywords: kws, matched, missing };
}

// ---------- ATS check ----------
const VERBS = ('achieved administered analysed analyzed architected automated boosted built collaborated completed conducted coordinated created cut decreased delivered designed developed directed drove earned enabled engineered established executed expanded generated grew guided handled headed implemented improved increased initiated introduced launched led maintained managed mentored migrated negotiated optimised optimized organised organized oversaw performed planned prepared presented produced raised reduced resolved revamped saved scaled secured served set shipped simplified sold solved spearheaded streamlined supervised supported taught tested trained transformed upgraded won worked wrote').split(' ');
const WEAK = /^(responsible for|duties included|worked on|helped( with)?|involved in|tasked with|participated in)\b/i;
const STD_HEADINGS = { experience: /experience|employment|work|career|professional/i, education: /education|academic|qualification/i, skills: /skill|expertise|competenc|technolog/i };

// templateInfo: { ats: true|false, name } of the resume's template.
function atsCheck(d, templateInfo = {}, jd = '') {
  const issues = [];   // { level: 'high' | 'medium' | 'low', sec, text }
  const good = [];
  const tip = (level, sec, text) => issues.push({ level, sec, text });
  const cats = [];
  const fresher = isFresher(d);

  // 1. Contact details (10)
  {
    let s = 0;
    if (clean(d.fullName)) s += 2; else tip('high', 'personal', 'Add your full name.');
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean(d.email))) s += 3; else tip('high', 'personal', 'Add a valid email address. Recruiters and ATS software need it to contact you.');
    if (String(d.phone || '').replace(/\D/g, '').length >= 10) s += 3; else tip('high', 'personal', 'Add your phone number with all 10 digits.');
    if (clean(d.location)) s += 1; else tip('low', 'personal', 'Add your city. Many recruiters filter by location.');
    if (clean(d.website)) s += 1; else tip('low', 'personal', 'Add your LinkedIn profile link.');
    if (s >= 9) good.push('Contact details are complete.');
    cats.push({ key: 'contact', label: 'Contact details', score: s, max: 10 });
  }
  // 2. Summary (10)
  {
    const n = clean(d.summary).length; let s = 0;
    if (!n) tip('high', 'personal', 'Write a 2 to 4 line summary at the top. It is the first thing a recruiter reads.');
    else if (n < 80) { s = 5; tip('medium', 'personal', 'Your summary is very short. Aim for 2 to 4 lines covering your role, years of experience and strongest skills.'); }
    else if (n > 700) { s = 7; tip('low', 'personal', 'Your summary is long. Keep it to 2 to 4 lines so it is read.'); }
    else { s = 10; good.push('Summary is a good length.'); }
    if (clean(d.jobTitle)) { /* fine */ } else { s = Math.max(0, s - 2); tip('medium', 'personal', 'Add a job title under your name (for example "Software Engineer"). ATS software matches it against the job.'); }
    cats.push({ key: 'summary', label: 'Summary and job title', score: s, max: 10 });
  }
  // 3. Experience (25). Freshers are scored on projects and internships instead.
  {
    let s = 0;
    const js = jobs(d), pj = projects(d);
    if (fresher) {
      if (pj.length >= 2) s += 12; else if (pj.length === 1) { s += 7; tip('medium', 'projects', 'Add one more project. As a fresher, projects are your experience.'); }
      else tip('high', 'projects', 'Add projects or an internship. With no work experience, they show what you can do.');
      const pl = pj.flatMap((p) => lines(p.details));
      if (pl.length >= pj.length * 2 && pj.length) s += 8; else if (pj.length) { s += 3; tip('medium', 'projects', 'Describe each project in 2 or 3 points: what you built, the tools used and the result.'); }
      if (pl.some((t) => /\d/.test(t))) s += 5; else if (pj.length) tip('low', 'projects', 'Add a number to a project point, such as users, marks, time saved or team size.');
    } else {
      const dated = js.filter((e) => clean(e.role) && clean(e.company) && clean(e.start));
      s += Math.round(8 * (dated.length / js.length));
      if (dated.length < js.length) tip('high', 'experience', 'Every job needs a job title, company name and start date. ATS software reads these three fields first.');
      const bl = js.map((e) => lines(e.details));
      const all = bl.flat();
      const thin = bl.filter((b) => b.length < 2).length;
      if (!all.length) tip('high', 'experience', 'Add achievement points under each job, one per line.');
      else if (thin) { s += 3; tip('medium', 'experience', `${thin === 1 ? 'One job has' : thin + ' jobs have'} fewer than 2 points. Add 3 to 5 achievement points per job.`); }
      else s += 6;
      if (all.length) {
        const verbed = all.filter((t) => VERBS.includes(t.split(/\s+/)[0].toLowerCase())).length / all.length;
        s += Math.round(5 * Math.min(1, verbed / 0.6));
        if (verbed < 0.5) tip('medium', 'experience', 'Start each point with an action verb such as Led, Built, Reduced or Managed.');
        const weak = all.filter((t) => WEAK.test(t));
        if (weak.length) tip('medium', 'experience', `Replace weak openings like "${weak[0].split(/\s+/).slice(0, 2).join(' ')}…" with what you achieved.`);
        const nums = all.filter((t) => /\d/.test(t)).length / all.length;
        s += Math.round(6 * Math.min(1, nums / 0.4));
        if (nums < 0.3) tip('high', 'experience', 'Add numbers to your achievements: percentages, amounts, team size or time saved. Only ' + Math.round(nums * 100) + '% of your points have one.');
        else good.push('Your achievements include numbers.');
      }
    }
    cats.push({ key: 'experience', label: fresher ? 'Projects and internships' : 'Work experience', score: Math.min(25, s), max: 25 });
  }
  // 4. Education (10)
  {
    const ed = schools(d); let s = 0;
    if (!ed.length) tip('high', 'education', 'Add your education: degree, college and year.');
    else {
      s = 6;
      if (ed.every((e) => clean(e.degree) && clean(e.school))) s += 2; else tip('medium', 'education', 'Give both the degree and the college name for each entry.');
      if (ed.some((e) => clean(e.end) || clean(e.start))) s += 2; else tip('low', 'education', 'Add the passing year to your education.');
    }
    cats.push({ key: 'education', label: 'Education', score: s, max: 10 });
  }
  // 5. Skills (15)
  {
    const n = skillNames(d).length; let s = Math.min(15, Math.round((n / 8) * 15));
    if (!n) tip('high', 'more', 'Add a skills section. ATS software searches it for the keywords of the job.');
    else if (n < 6) tip('medium', 'more', `You list ${n} skill${n === 1 ? '' : 's'}. Aim for 8 to 12 that match the jobs you want.`);
    else if (n > 20) { s = 12; tip('low', 'more', 'You list more than 20 skills. Keep the 10 to 15 most relevant ones.'); }
    else good.push('Skills section has enough keywords.');
    cats.push({ key: 'skills', label: 'Skills', score: s, max: 15 });
  }
  // 6. Format and readability (15)
  {
    let s = 0;
    if (templateInfo.ats) { s += 8; good.push(`The ${templateInfo.name || 'chosen'} template is ATS-friendly.`); }
    else { s += 3; tip('high', 'template', `The ${templateInfo.name || 'current'} template is a creative design. For online applications, switch to a template marked "ATS ✓".`); }
    const words = resumeText(d).split(/\s+/).filter(Boolean).length;
    if (words < 120) tip('medium', 'personal', 'Your resume has very little text. Fill in more sections so there is enough to match against a job.');
    else if (words > 900) { s += 2; tip('low', 'experience', 'Your resume is long. Keep it to 1 page (freshers) or 2 pages.'); }
    else s += 4;
    const titles = d.sectionTitles || {};
    const odd = Object.keys(STD_HEADINGS).filter((k) => clean(titles[k]) && !STD_HEADINGS[k].test(titles[k]));
    if (odd.length) tip('medium', odd[0] === 'skills' ? 'more' : odd[0], `You renamed the ${odd.join(' and ')} heading. ATS software looks for standard headings such as "Experience", "Education" and "Skills".`);
    else s += 3;
    cats.push({ key: 'format', label: 'Format and readability', score: s, max: 15 });
  }
  // 7. Match with the job description (15), only when one was pasted
  let kw = null;
  if (clean(jd).length >= 40) {
    kw = matchKeywords(d, jd);
    const pct = kw.keywords.length ? kw.matched.length / kw.keywords.length : 0;
    cats.push({ key: 'keywords', label: 'Match with the job description', score: Math.round(15 * pct), max: 15 });
    if (kw.missing.length) tip(pct < 0.5 ? 'high' : 'medium', 'more', `The job description mentions ${kw.missing.slice(0, 6).join(', ')}${kw.missing.length > 6 ? ' and more' : ''}. Add the ones you really have to your skills or experience.`);
    if (pct >= 0.7) good.push('Your resume covers most keywords of this job.');
  }
  const got = cats.reduce((a, c) => a + c.score, 0), max = cats.reduce((a, c) => a + c.max, 0);
  const score = Math.round((got / max) * 100);
  const order = { high: 0, medium: 1, low: 2 };
  issues.sort((a, b) => order[a.level] - order[b.level]);
  const verdict = score >= 85 ? 'Excellent. This resume is ready to send.' : score >= 70 ? 'Good. A few fixes will make it stronger.' : score >= 50 ? 'Fair. Fix the points marked High first.' : 'Needs work. Start with the points marked High.';
  return { score, verdict, categories: cats, issues, good, keywords: kw, withJd: !!kw, fresher };
}

// ---------- cover letter ----------
const TONES = ['professional', 'friendly', 'confident'];
function coverLetter(d, f = {}) {
  const tone = TONES.includes(f.tone) ? f.tone : 'professional';
  const role = clean(f.role) || clean(d.jobTitle) || 'the open position';
  const company = clean(f.company), manager = clean(f.manager);
  const name = clean(d.fullName) || 'Your Name';
  const sk = skillNames(d), yrs = years(d), fresher = isFresher(d), js = jobs(d), ed = schools(d)[0];
  const kw = clean(f.jd).length >= 40 ? matchKeywords(d, f.jd) : null;
  // Skills to talk about: the ones the job asks for first
  const relevant = kw ? sk.filter((s) => kw.matched.some((k) => s.toLowerCase().includes(k) || k.includes(s.toLowerCase()))) : [];
  const top = [...new Set([...relevant, ...sk])].slice(0, 4);
  const at = company ? ` at ${company}` : '';
  const ach = achievements(d, 2);

  const open = {
    professional: `I am writing to apply for the ${role} position${at}.`,
    friendly: `I was really glad to see the ${role} opening${at}, and I would love to be considered for it.`,
    confident: `I am applying for the ${role} position${at} because my background is a strong match for what the role needs.`,
  }[tone];
  let intro;
  if (fresher) {
    intro = `${open} I ${ed && clean(ed.degree) ? `${/present|pursuing/i.test(ed.end || '') ? 'am completing' : 'hold'} a ${clean(ed.degree)}${clean(ed.school) ? ` from ${clean(ed.school)}` : ''}` : 'have recently completed my studies'}${top.length ? ` and have built a solid base in ${joinAnd(top.slice(0, 3))}` : ''}.`;
  } else {
    const cur = js[0];
    intro = `${open} I ${yrs >= 1 ? `have ${yrs}+ year${yrs === 1 ? '' : 's'} of experience` : 'have hands-on experience'}${clean(d.jobTitle) ? ` as a ${clean(d.jobTitle)}` : ''}${cur && clean(cur.company) ? `, most recently at ${clean(cur.company)}` : ''}${top.length ? `, with strengths in ${joinAnd(top.slice(0, 3))}` : ''}.`;
  }
  let body;
  if (fresher) {
    const pj = projects(d).slice(0, 2);
    body = pj.length
      ? `During my studies I worked on ${joinAnd(pj.map((p) => `"${clean(p.name)}"`))}${lines(pj[0].details)[0] ? `, where I ${lowerFirst(noDot(lines(pj[0].details)[0]))}` : ''}. These projects taught me to learn quickly, work to deadlines and take ownership of my work.`
      : 'I learn quickly, take ownership of my work and am ready to put in the effort a first role needs.';
  } else if (ach.length) {
    body = `In my recent work I ${lowerFirst(noDot(ach[0].t))}${ach[1] ? `. I also ${lowerFirst(noDot(ach[1].t))}` : ''}. ${tone === 'confident' ? 'I deliver results like these consistently, and I will bring the same focus to your team.' : 'I would bring the same care and ownership to this role.'}`;
  } else {
    body = `In my ${js.length > 1 ? 'roles' : 'role'}${js[0] && clean(js[0].company) ? ` at ${joinAnd(js.slice(0, 2).map((e) => clean(e.company)).filter(Boolean))}` : ''} I have taken full ownership of my work and delivered on time.`;
  }
  const fit = kw && kw.matched.length
    ? `Your job description asks for ${joinAnd(kw.matched.slice(0, 4))}, and these are areas I ${fresher ? 'have studied and practised' : 'work with regularly'}.${company ? ` I am keen to contribute to ${company} and grow with the team.` : ''}`
    : `${company ? `I am keen to join ${company} because the role matches both my skills and where I want to grow.` : 'The role matches both my skills and where I want to grow.'}${top.length > 3 ? ` I am also comfortable with ${top[3]}.` : ''}`;
  const extra = clean(f.extra);
  const close = {
    professional: 'Thank you for your time and consideration. I would welcome the chance to discuss how I can contribute, and I am available for an interview at your convenience.',
    friendly: 'Thank you for reading my application. I would be happy to talk whenever it suits you, and I look forward to hearing from you.',
    confident: 'I would value the chance to show you what I can bring to the team. I am available for an interview at your convenience and look forward to speaking with you.',
  }[tone];
  const contact = [clean(d.phone), clean(d.email)].filter(Boolean).join(' | ');
  const text = [
    name, [clean(d.location), contact].filter(Boolean).join('\n'), '', today(), '',
    ...(company ? [manager || 'Hiring Manager', company, ''] : []),
    `Dear ${manager || 'Hiring Manager'},`, '', intro, '', body, '', fit, ...(extra ? ['', extra] : []), '', close, '',
    tone === 'friendly' ? 'Warm regards,' : 'Yours sincerely,', name,
  ].join('\n');
  return { text, title: `Cover letter${company ? ' – ' + company : ''}${f.role ? ' (' + clean(f.role) + ')' : ''}` };
}

// ---------- LinkedIn profile ----------
function linkedin(d, f = {}) {
  const role = clean(f.targetRole) || clean(d.jobTitle) || 'Professional';
  const sk = skillNames(d), yrs = years(d), fresher = isFresher(d), js = jobs(d), ed = schools(d)[0];
  const cur = js[0];
  const top3 = sk.slice(0, 3);
  const headlines = [
    [role, ...top3].join(' | '),
    fresher ? `${ed && clean(ed.degree) ? clean(ed.degree) + ' graduate' : 'Graduate'} | Aspiring ${role}${top3.length ? ' | ' + top3.slice(0, 2).join(', ') : ''}`
      : `${role}${cur && clean(cur.company) ? ' at ' + clean(cur.company) : ''}${yrs ? ` | ${yrs}+ years` : ''}${top3[0] ? ' | ' + top3[0] : ''}`,
    fresher ? `${role} | Quick learner${top3.length ? ' skilled in ' + joinAnd(top3) : ''} | Open to opportunities`
      : `${role}${top3.length ? ' helping teams deliver with ' + joinAnd(top3.slice(0, 2)) : ''}${yrs >= 5 ? ' | Team leadership' : ''}`,
  ].map((h) => h.slice(0, 220));
  const ach = achievements(d, 3);
  const about = [
    fresher
      ? `I am ${ed && clean(ed.degree) ? `a ${clean(ed.degree)} graduate${clean(ed.school) ? ` from ${clean(ed.school)}` : ''}` : 'a recent graduate'} starting my career as a ${role}. ${top3.length ? `I enjoy working with ${joinAnd(top3)} and ` : 'I '}learn new tools quickly.`
      : `I am a ${role}${yrs ? ` with ${yrs}+ years of experience` : ''}${cur && clean(cur.company) ? `, currently at ${clean(cur.company)}` : ''}. ${top3.length ? `My work centres on ${joinAnd(top3)}.` : ''}`,
    ach.length ? 'Some things I am proud of:\n' + ach.map((a) => `• ${noDot(a.t)}`).join('\n')
      : (projects(d).length ? 'Projects I have built:\n' + projects(d).slice(0, 3).map((p) => `• ${clean(p.name)}${lines(p.details)[0] ? ': ' + noDot(lines(p.details)[0]) : ''}`).join('\n') : ''),
    sk.length ? `Skills: ${sk.slice(0, 12).join(' · ')}` : '',
    `${fresher ? 'I am open to entry-level roles and internships' : 'I am open to new opportunities'}${clean(d.location) ? ` in ${clean(d.location).split(',')[0]} or remote` : ''}. ${clean(d.email) ? `Reach me at ${clean(d.email)}.` : 'Feel free to message me here.'}`,
  ].filter(Boolean).join('\n\n');
  const experience = js.slice(0, 4).map((e) => ({
    title: [clean(e.role), clean(e.company)].filter(Boolean).join(' · '),
    dates: [clean(e.start), clean(e.end)].filter(Boolean).join(' – '),
    text: lines(e.details).map((t) => `• ${noDot(t)}`).join('\n') || `• Describe 2 or 3 results you delivered as ${clean(e.role) || 'part of the team'}.`,
  }));
  const kw = clean(f.jd).length >= 40 ? matchKeywords(d, f.jd) : null;
  const skillsToAdd = [...new Set([...sk, ...(kw ? kw.matched : [])])].slice(0, 20);
  const tips = [
    'Use a clear, friendly photo of your face on a plain background.',
    `Set your profile link to linkedin.com/in/${(clean(d.fullName) || 'your-name').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}.`,
    'Switch on "Open to work" for recruiters only, and list 3 to 5 job titles you want.',
    'Add all the skills below and ask 3 colleagues or classmates to endorse them.',
    fresher ? 'Add your projects under "Projects" with a link to the code or a demo.' : 'Ask a past manager for one recommendation. Profiles with recommendations get more replies.',
  ];
  const text = `HEADLINE (pick one)\n${headlines.map((h, i) => `${i + 1}. ${h}`).join('\n')}\n\nABOUT\n${about}\n\n${experience.length ? 'EXPERIENCE\n' + experience.map((e) => `${e.title}${e.dates ? ' (' + e.dates + ')' : ''}\n${e.text}`).join('\n\n') + '\n\n' : ''}SKILLS TO ADD\n${skillsToAdd.join(', ')}`;
  return { headlines, about, experience, skills: skillsToAdd, tips, text, title: `LinkedIn profile – ${role}` };
}

// ---------- HR emails ----------
// Each type: label, what it is for, which extra fields the form asks, and the writer.
const EMAILS = {
  apply: { label: 'Job application', desc: 'Send your resume for an opening', fields: ['role', 'company', 'recipient', 'source'],
    write: (c) => ({ subject: `Application for ${c.role}${c.name ? ' – ' + c.name : ''}`, body: [
      `I am writing to apply for the ${c.role} position${c.at}${c.source ? `, which I found on ${c.source}` : ''}.`,
      c.pitch,
      `My resume is attached for your review. I would welcome the chance to discuss how I can contribute${c.company ? ` to ${c.company}` : ''}.`,
      'Thank you for your time and consideration.'] }) },
  followup: { label: 'Follow-up after applying', desc: 'No reply yet? Ask politely', fields: ['role', 'company', 'recipient', 'date'],
    write: (c) => ({ subject: `Following up on my application for ${c.role}`, body: [
      `I applied for the ${c.role} position${c.at}${c.date ? ` on ${c.date}` : ' recently'} and wanted to follow up on the status of my application.`,
      `I am still very interested in the role${c.top ? `, and I believe my experience with ${c.top} would be useful to your team` : ''}.`,
      'Please let me know if you need any further information from me. Thank you for your time.'] }) },
  thanks: { label: 'Thank you after interview', desc: 'Send within 24 hours of the interview', fields: ['role', 'company', 'recipient', 'date', 'note'],
    write: (c) => ({ subject: `Thank you for the ${c.role} interview`, body: [
      `Thank you for taking the time to speak with me${c.date ? ` on ${c.date}` : ''} about the ${c.role} position${c.at}.`,
      c.note ? `I especially enjoyed our discussion about ${c.note}.` : 'I enjoyed learning more about the team and the work ahead.',
      'Our conversation made me even more interested in the role, and I am confident I can contribute from the start.',
      'Please let me know if you need anything else from me. I look forward to hearing from you.'] }) },
  accept: { label: 'Accept a job offer', desc: 'Confirm the offer and joining date', fields: ['role', 'company', 'recipient', 'date'],
    write: (c) => ({ subject: `Acceptance of offer – ${c.role}`, body: [
      `Thank you for offering me the ${c.role} position${c.at}. I am delighted to accept.`,
      c.date ? `As discussed, I confirm my joining date as ${c.date}.` : 'Please confirm my joining date and let me know the next steps.',
      'Please tell me if there are any documents or formalities I should complete before joining.',
      'I look forward to working with the team.'] }) },
  negotiate: { label: 'Salary negotiation', desc: 'Ask for a better offer, politely', fields: ['role', 'company', 'recipient', 'amount'],
    write: (c) => ({ subject: `Regarding the offer for ${c.role}`, body: [
      `Thank you for the offer for the ${c.role} position${c.at}. I am excited about the role and keen to join.`,
      `Before I accept, I would like to discuss the compensation. Based on my ${c.yrs ? c.yrs + '+ years of experience' : 'skills'}${c.top ? ` in ${c.top}` : ''} and current market rates, ${c.amount ? `I was expecting a figure closer to ${c.amount}` : 'I was expecting a somewhat higher figure'}.`,
      'I am open to a conversation and confident we can find a number that works for both sides.',
      'Thank you for your understanding. I look forward to your reply.'] }) },
  decline: { label: 'Decline a job offer', desc: 'Say no and keep the relationship', fields: ['role', 'company', 'recipient'],
    write: (c) => ({ subject: `Offer for ${c.role}`, body: [
      `Thank you very much for offering me the ${c.role} position${c.at}, and for the time you and the team spent with me.`,
      'After careful thought, I have decided to decline the offer, as I have accepted another opportunity that is closer to my career goals.',
      `This was not an easy decision. I was impressed by ${c.company || 'your company'} and hope our paths cross again.`,
      'Thank you again, and I wish you and the team all the best.'] }) },
  resign: { label: 'Resignation', desc: 'Leave your job on good terms', fields: ['role', 'company', 'recipient', 'date'],
    write: (c) => ({ subject: `Resignation – ${c.name || c.role}`, body: [
      `Please accept this email as my formal resignation from the position of ${c.role}${c.at}.`,
      c.date ? `As per my notice period, my last working day will be ${c.date}.` : 'I will serve my notice period as per company policy. Please confirm my last working day.',
      'Thank you for the support and opportunities I have received here. I have learned a great deal and enjoyed working with the team.',
      'I will do everything I can to hand over my work smoothly before I leave.'] }) },
  referral: { label: 'Ask for a referral', desc: 'Ask someone you know to refer you', fields: ['role', 'company', 'recipient'],
    write: (c) => ({ subject: `Request for a referral – ${c.role}${c.company ? ' at ' + c.company : ''}`, body: [
      `I hope you are doing well. I noticed an opening for ${c.role}${c.at}, and I believe it is a good match for my background.`,
      c.pitch,
      'Would you be comfortable referring me for this role? I have attached my resume, and I am happy to share any other details you need.',
      'I understand if it is not possible. Thank you for considering it either way.'] }) },
  extension: { label: 'Ask for a later joining date', desc: 'Request more time before you join', fields: ['role', 'company', 'recipient', 'date'],
    write: (c) => ({ subject: `Request to extend joining date – ${c.role}`, body: [
      `Thank you again for the offer for the ${c.role} position${c.at}. I am looking forward to joining.`,
      `Because of my notice period with my current employer, I would like to request ${c.date ? `a revised joining date of ${c.date}` : 'a later joining date'}.`,
      'I remain fully committed to the role and will keep you updated on my release date.',
      'Thank you for your understanding. Please let me know if this works for you.'] }) },
  cold: { label: 'Ask about openings', desc: 'Write to a company with no advertised job', fields: ['role', 'company', 'recipient'],
    write: (c) => ({ subject: `${c.role} – exploring opportunities${c.company ? ' at ' + c.company : ''}`, body: [
      `I am writing to ask whether you have any current or upcoming openings for a ${c.role}${c.at}.`,
      c.pitch,
      `I have followed ${c.company || 'your company'} for some time and would value the chance to contribute. My resume is attached.`,
      'Thank you for your time. I would be glad to speak whenever it suits you.'] }) },
};
function hrEmail(d, f = {}) {
  const type = EMAILS[f.type] ? f.type : 'apply';
  const sk = skillNames(d), yrs = years(d), fresher = isFresher(d), ed = schools(d)[0];
  const role = clean(f.role) || clean(d.jobTitle) || 'the position';
  const company = clean(f.company);
  const name = clean(d.fullName);
  const top = joinAnd(sk.slice(0, 3));
  const pitch = fresher
    ? `I ${ed && clean(ed.degree) ? `hold a ${clean(ed.degree)}${clean(ed.school) ? ` from ${clean(ed.school)}` : ''}` : 'have recently completed my studies'}${top ? ` and have worked with ${top} in my projects` : ''}.`
    : `I have ${yrs ? yrs + '+ years of' : 'solid'} experience${clean(d.jobTitle) ? ` as a ${clean(d.jobTitle)}` : ''}${top ? `, with strengths in ${top}` : ''}.`;
  const c = { role, company, at: company ? ` at ${company}` : '', name, top, yrs, pitch,
    date: clean(f.date), amount: clean(f.amount), note: clean(f.note), source: clean(f.source) };
  const out = EMAILS[type].write(c);
  const sign = [f.tone === 'friendly' ? 'Warm regards,' : 'Best regards,', name || 'Your Name', clean(d.phone)].filter(Boolean).join('\n');
  const greet = f.tone === 'friendly' && clean(f.recipient) ? `Hi ${clean(f.recipient).split(' ')[0]},` : `Dear ${clean(f.recipient) || (type === 'referral' ? 'Sir / Madam' : 'Hiring Manager')},`;
  const body = [greet, '', out.body.filter(Boolean).join('\n\n'), '', sign].join('\n');
  return { subject: out.subject, body, text: `Subject: ${out.subject}\n\n${body}`, title: `${EMAILS[type].label}${company ? ' – ' + company : ''}`, type };
}
const emailTypes = () => Object.entries(EMAILS).map(([id, e]) => ({ id, label: e.label, desc: e.desc, fields: e.fields }));

// ---------- interview practice ----------
const Q = (cat, q, tip) => ({ cat, q, tip });
const BANK = {
  hr: [
    Q('hr', 'Tell me about yourself.', 'Present, past, future: your current role or degree, 2 achievements, then why you want this job. Keep it under 2 minutes.'),
    Q('hr', 'Why do you want to work for our company?', 'Name one thing about the company (product, growth, culture) and link it to your skills.'),
    Q('hr', 'What are your strengths?', 'Pick 2 or 3 strengths the job needs and give a short example for each.'),
    Q('hr', 'What is your biggest weakness?', 'Choose a real but small weakness and say what you are doing to improve it.'),
    Q('hr', 'Where do you see yourself in five years?', 'Show you want to grow in this field and with this company. Avoid naming a different career.'),
    Q('hr', 'Why should we hire you?', 'Match 3 things from the job description with 3 things you have done.'),
    Q('hr', 'What are your salary expectations?', 'Give a researched range, say you are flexible, and ask about the full package.'),
    Q('hr', 'Why are you leaving your current job?', 'Stay positive: growth, learning, bigger challenges. Never criticise your employer.'),
    Q('hr', 'Do you have any questions for us?', 'Always ask 2: about the team, the first 3 months, or how success is measured.'),
    Q('hr', 'Are you willing to relocate or work in shifts?', 'Answer honestly. If you have limits, say them clearly and politely.'),
  ],
  behavioural: [
    Q('behavioural', 'Tell me about a time you faced a difficult problem at work. How did you solve it?', 'Use STAR: Situation, Task, Action, Result. Spend most of the time on your actions.'),
    Q('behavioural', 'Describe a time you worked under pressure or with a tight deadline.', 'Explain how you prioritised, what you delivered, and the result.'),
    Q('behavioural', 'Tell me about a conflict with a teammate and how you handled it.', 'Show that you listened, stayed calm and focused on the work, not the person.'),
    Q('behavioural', 'Tell me about a mistake you made and what you learned.', 'Own the mistake, say how you fixed it, and what you do differently now.'),
    Q('behavioural', 'Describe a time you led a team or took initiative.', 'You do not need a manager title. Pick a moment you stepped up.'),
    Q('behavioural', 'Give an example of a goal you set and how you achieved it.', 'Choose a goal with a number or a clear result.'),
    Q('behavioural', 'Tell me about a time you had to learn something new quickly.', 'Name the skill, how you learned it, and how fast you used it for real work.'),
    Q('behavioural', 'Describe a time you dealt with an unhappy customer or stakeholder.', 'Show empathy first, then the solution, then the result.'),
  ],
  fresher: [
    Q('fresher', 'Tell me about your final year project.', 'The problem, your part in it, the tools you used, and the result.'),
    Q('fresher', 'Why did you choose your course or branch?', 'Link it to a real interest and to the job you are applying for.'),
    Q('fresher', 'What did you learn from your internship or college activities?', 'One technical lesson and one teamwork lesson.'),
    Q('fresher', 'How do you keep learning outside your syllabus?', 'Mention courses, projects, competitions or open source.'),
    Q('fresher', 'Are you comfortable with a service agreement or bond?', 'Know your answer before the interview and ask about the terms.'),
  ],
  software: [
    Q('role', 'Walk me through a project you built end to end.', 'Architecture, your decisions, trade-offs and what you would change.'),
    Q('role', 'How do you debug a problem in production?', 'Reproduce, read logs, narrow down, fix, add a test, share what you learned.'),
    Q('role', 'How do you make sure your code is of good quality?', 'Tests, code review, small commits, readable names.'),
    Q('role', 'Explain a technical concept you know well to a non-technical person.', 'Use a simple real-life comparison.'),
    Q('role', 'How do you decide between two technical approaches?', 'Requirements, cost, time, team skills, maintenance.'),
    Q('role', 'Tell me about a time you improved performance.', 'Measure before and after, and give the number.'),
  ],
  data: [
    Q('role', 'Describe an analysis that changed a business decision.', 'The question, the data, your method and the decision it led to.'),
    Q('role', 'How do you handle missing or dirty data?', 'Find out why it is missing first, then choose to remove, fill or flag it.'),
    Q('role', 'How would you explain a complex result to a manager?', 'Lead with the answer, one chart, then the detail if asked.'),
    Q('role', 'Which tools do you use and why?', 'Match the tool to the task: SQL for querying, Excel for quick checks, Python for larger work.'),
    Q('role', 'How do you check that your numbers are right?', 'Cross-check totals, sample rows, compare with a known figure.'),
  ],
  marketing: [
    Q('role', 'Tell me about a campaign you ran and its results.', 'Goal, audience, channel, budget, and the result in numbers.'),
    Q('role', 'How do you measure whether marketing is working?', 'Pick the metrics that match the goal: leads, cost per lead, conversion, revenue.'),
    Q('role', 'How would you promote our product with a small budget?', 'Choose one channel, explain why, and how you would test it.'),
    Q('role', 'Which brand does marketing well, and why?', 'Pick one example and explain what you would copy.'),
    Q('role', 'How do you find out what customers want?', 'Talk to them, read reviews, look at search data and past campaigns.'),
  ],
  sales: [
    Q('role', 'Sell me this pen.', 'Ask questions first to find the need, then match the product to it.'),
    Q('role', 'Tell me about your biggest sale.', 'How you found the customer, the objection, and how you closed.'),
    Q('role', 'How do you handle rejection?', 'Show that you learn from each "no" and keep your activity up.'),
    Q('role', 'How do you reach your monthly target?', 'Break it into weekly activity: calls, meetings, proposals.'),
    Q('role', 'How do you handle a customer who says the price is too high?', 'Find the real concern, show value, and offer options before discounts.'),
  ],
  finance: [
    Q('role', 'Walk me through how you close the books at month end.', 'List your steps in order and the checks you do.'),
    Q('role', 'How do you make sure your work is accurate?', 'Reconciliations, a second check, and clear working papers.'),
    Q('role', 'Explain GST input credit in simple words.', 'Keep it short and give one example.'),
    Q('role', 'Tell me about an error you found and corrected.', 'How you spotted it, the amount, and how you prevented it happening again.'),
    Q('role', 'Which accounting software have you used?', 'Name the software and exactly what you did in it.'),
  ],
  hrjob: [
    Q('role', 'How do you source candidates for a hard-to-fill role?', 'Channels, referrals, and how you write the job post.'),
    Q('role', 'How do you handle a complaint between two employees?', 'Listen to both, stay neutral, follow the policy, document it.'),
    Q('role', 'How do you reduce the time it takes to hire?', 'Clear requirements, fast feedback, fewer interview rounds.'),
    Q('role', 'How would you improve employee engagement?', 'Start by asking employees, then choose 2 or 3 actions and measure them.'),
  ],
  support: [
    Q('role', 'How do you deal with an angry customer?', 'Listen without interrupting, apologise, solve, and confirm they are satisfied.'),
    Q('role', 'What does good customer service mean to you?', 'A fast, correct answer given with respect.'),
    Q('role', 'How do you handle many tickets at once?', 'Prioritise by urgency and impact, and keep customers informed.'),
    Q('role', 'Tell me about a time you went the extra mile for a customer.', 'A short story with a clear result.'),
  ],
  design: [
    Q('role', 'Walk me through your design process.', 'Research, ideas, wireframes, testing, final design.'),
    Q('role', 'Show me a design you are proud of. Why?', 'Explain the problem and the decisions, not just the look.'),
    Q('role', 'How do you handle feedback you disagree with?', 'Ask for the reason, test both options if you can.'),
    Q('role', 'How do you design for users you are not like?', 'Research, interviews and usability tests.'),
  ],
  general: [
    Q('role', 'What does a typical working day look like for you?', 'Show how you plan and prioritise.'),
    Q('role', 'Which achievement are you most proud of?', 'Pick one that is relevant to this job and has a clear result.'),
    Q('role', 'How do you keep your skills up to date?', 'Name specific courses, books or people you learn from.'),
    Q('role', 'How do you prioritise when everything is urgent?', 'Impact first, deadlines second, and tell people early if something will slip.'),
  ],
};
const FAMILIES = [
  ['software', /develop|engineer|program|software|full.?stack|front.?end|back.?end|devops|android|ios|qa|test|java|python|react|node/i],
  ['data', /data|analyst|analytics|scientist|bi\b|sql|machine learning|statistic/i],
  ['marketing', /market|seo|content|brand|social media|digital/i],
  ['sales', /sales|business development|bde|account manager|relationship manager/i],
  ['finance', /account|financ|audit|tax|tally|ca\b|bank|credit|payable|receivable/i],
  ['hrjob', /\bhr\b|human resource|recruit|talent/i],
  ['support', /support|customer|bpo|call cent|service desk|helpdesk/i],
  ['design', /design|ux|ui\b|graphic|creative/i],
];
function family(d, role) {
  const t = `${role || ''} ${d.jobTitle || ''}`;
  const f = FAMILIES.find(([, re]) => re.test(t)) || FAMILIES.find(([, re]) => re.test(String(d.skills || '')));
  return f ? f[0] : 'general';
}
const FAMILY_LABEL = { software: 'Software and IT', data: 'Data and analytics', marketing: 'Marketing', sales: 'Sales', finance: 'Accounts and finance', hrjob: 'Human resources', support: 'Customer support', design: 'Design', general: 'General' };
// Stable id for a question, so saved answers stay attached to it
const qid = (q) => require('crypto').createHash('sha1').update(q.toLowerCase()).digest('hex').slice(0, 12);

// The free question bank for this resume: HR, behavioural (or fresher) and role questions.
function interviewBank(d, role) {
  const fam = family(d, role);
  const fresher = isFresher(d);
  const hr = fresher ? BANK.hr.filter((x) => !/leaving your current job/.test(x.q)) : BANK.hr;
  const qs = [...hr, ...(fresher ? BANK.fresher : []), ...BANK.behavioural, ...BANK[fam]];
  return { family: fam, familyLabel: FAMILY_LABEL[fam], fresher, questions: qs.map((x) => ({ id: qid(x.q), ...x })) };
}
// Personal pack: questions an interviewer would ask from THIS resume, with a draft answer for each.
function interviewPack(d, f = {}) {
  const role = clean(f.role) || clean(d.jobTitle) || 'this role';
  const company = clean(f.company);
  const sk = skillNames(d), yrs = years(d), fresher = isFresher(d), js = jobs(d), ed = schools(d)[0], ach = achievements(d, 3), pj = projects(d);
  const top = joinAnd(sk.slice(0, 3));
  const out = [];
  const add = (q, a, tip) => out.push({ id: qid(q), cat: 'personal', q, answer: a, tip: tip || 'This is a draft from your resume. Rewrite it in your own words and say it aloud twice.' });
  add('Tell me about yourself.',
    fresher
      ? `I am ${clean(d.fullName) || 'a recent graduate'}${ed && clean(ed.degree) ? `, and I ${/present|pursuing/i.test(ed.end || '') ? 'am completing' : 'completed'} my ${clean(ed.degree)}${clean(ed.school) ? ` at ${clean(ed.school)}` : ''}` : ''}. ${top ? `During my studies I focused on ${top}. ` : ''}${pj[0] ? `My main project was "${clean(pj[0].name)}"${lines(pj[0].details)[0] ? `, where I ${lowerFirst(noDot(lines(pj[0].details)[0]))}` : ''}. ` : ''}I am now looking for a ${role} role where I can learn fast and contribute to real work.`
      : `I am a ${clean(d.jobTitle) || role}${yrs ? ` with ${yrs}+ years of experience` : ''}${js[0] && clean(js[0].company) ? `, currently at ${clean(js[0].company)}` : ''}. ${top ? `My main strengths are ${top}. ` : ''}${ach[0] ? `Recently I ${lowerFirst(noDot(ach[0].t))}. ` : ''}${js[1] && clean(js[1].company) ? `Before that I worked at ${clean(js[1].company)}${clean(js[1].role) ? ` as a ${clean(js[1].role)}` : ''}. ` : ''}I am now looking for a ${role} role${company ? ` at ${company}` : ''} where I can take on bigger challenges.`);
  add(`Why should we hire you for ${role}?`,
    `${top ? `You need someone strong in ${top}, and that is what I ${fresher ? 'have trained in' : 'do every day'}. ` : ''}${ach[0] ? `For example, I ${lowerFirst(noDot(ach[0].t))}. ` : ''}${ach[1] ? `I also ${lowerFirst(noDot(ach[1].t))}. ` : ''}I take ownership of my work, I learn quickly, and I will need very little hand-holding to start contributing.`);
  if (company) add(`Why do you want to join ${company}?`, `I have been following ${company} and I like the work you do. The ${role} role matches my ${top ? `skills in ${top}` : 'skills'}, and I see a place where I can both contribute and grow.`, `Add one real fact about ${company}: a product, a news item or a value from their website.`);
  ach.slice(0, 2).forEach((a) => add(`Your resume says: "${noDot(a.t)}". How did you do it?`,
    `Situation: at ${a.company || 'my company'} we needed to improve this area.\nTask: I was responsible for making it happen.\nAction: [explain the 2 or 3 steps you took and the tools you used].\nResult: ${noDot(a.t)}.`, 'Fill in the Action part with the real steps. Interviewers ask follow-up questions on numbers, so know how they were measured.'));
  sk.slice(0, 3).forEach((s) => add(`How have you used ${s} in your work?`,
    `I have used ${s} ${fresher ? (pj[0] ? `in my project "${clean(pj[0].name)}"` : 'in my coursework and projects') : (js[0] && clean(js[0].company) ? `at ${clean(js[0].company)}` : 'in my recent work')}. [Give one concrete example: what you built or did with ${s}, and the result.]`, 'Be ready for one deeper technical question on each skill you list.'));
  js.slice(0, 2).forEach((e) => { if (clean(e.company)) add(`What was your role at ${clean(e.company)}?`,
    `At ${clean(e.company)} I worked as ${clean(e.role) ? `a ${clean(e.role)}` : 'part of the team'}${clean(e.start) ? ` from ${clean(e.start)}${clean(e.end) ? ` to ${clean(e.end)}` : ''}` : ''}. ${lines(e.details).slice(0, 2).map((t) => `I ${lowerFirst(noDot(t))}.`).join(' ')}`); });
  const gap = (() => { const ys = js.map((e) => [yearOf(e.start), yearOf(e.end) || (/present|current|now/i.test(e.end || '') ? new Date().getFullYear() : null)]).filter(([a, b]) => a && b).sort((x, y) => x[0] - y[0]);
    for (let i = 1; i < ys.length; i++) if (ys[i][0] - ys[i - 1][1] >= 2) return [ys[i - 1][1], ys[i][0]]; return null; })();
  if (gap) add(`I see a gap between ${gap[0]} and ${gap[1]}. What were you doing?`, 'Answer honestly and briefly: say what you did in that time (study, family, health, a business), then what you learned and that you are fully ready to work now.', 'A short, calm, honest answer is best. Do not over-explain.');
  if (clean(f.jd).length >= 40) {
    const kw = matchKeywords(d, f.jd);
    if (kw.missing.length) add(`This role needs ${kw.missing.slice(0, 2).join(' and ')}. What is your experience with ${kw.missing.length > 1 ? 'them' : 'it'}?`,
      `I have not used ${kw.missing[0]} in a full project yet, but ${top ? `my experience with ${top} is close to it, and ` : ''}I have started learning it. I pick up new tools quickly: [give one example of something you learned fast].`, 'This keyword is in the job description but not in your resume, so expect this question.');
  }
  return { role, company, questions: out, title: `Interview pack – ${role}${company ? ' at ' + company : ''}` };
}

module.exports = { atsCheck, coverLetter, linkedin, hrEmail, emailTypes, interviewBank, interviewPack, keywords, matchKeywords, TONES, EMAIL_IDS: Object.keys(EMAILS), qid, helpers: { skillNames, years, isFresher, jobs, schools, projects, achievements, clean } };
