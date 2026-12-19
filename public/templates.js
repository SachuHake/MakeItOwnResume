// Resume templates. Each renders resume data into an A4 page (794 x 1123 px at 96 dpi).
// Colours inside SVG icons are written as plain hex because the PDF renderer cannot resolve CSS variables there.
(function () {
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const list = (s, sep = /,|\n/) => String(s || '').split(sep).map((x) => x.trim()).filter(Boolean);
  const lines = (s) => list(s, /\n/).map((l) => l.replace(/^[-•*]\s*/, ''));
  const bullets = (s) => { const l = lines(s); return l.length ? `<ul>${l.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''; };
  const range = (a, b) => [a, b].filter(Boolean).map(esc).join(' – ');
  const has = (arr) => Array.isArray(arr) && arr.some((e) => Object.values(e || {}).some((v) => String(v || '').trim()));
  const initials = (d) => (String(d.fullName || 'Your Name').trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join('') || 'YN').toUpperCase();

  // "React:4" -> { name: 'React', level: 4 }  (level 1-5, default 4)
  const skills = (s) => list(s).map((x) => { const m = x.match(/^(.*?)[\s:]+([1-5])$/); return m ? { name: m[1].trim(), level: +m[2] } : { name: x, level: 4 }; });

  const TEMPLATES = [
    { id: 'aurora', name: 'Aurora', desc: 'Gradient header with soft shapes', cat: 'creative', accent: '#7c3aed', tag: 'Popular' },
    { id: 'timeline', name: 'Timeline', desc: 'Your career on a clean timeline', cat: 'professional', accent: '#0369a1', tag: 'New' },
    { id: 'coder', name: 'Coder', desc: 'Dark sidebar, made for tech roles', cat: 'creative', accent: '#10b981', tag: 'New' },
    { id: 'elegant', name: 'Elegant', desc: 'Monogram and serif type on cream', cat: 'elegant', accent: '#a16207', tag: 'New' },
    { id: 'bold', name: 'Bold', desc: 'Big name block, numbered sections', cat: 'creative', accent: '#e11d48', tag: 'New' },
    { id: 'infographic', name: 'Infographic', desc: 'Icons, skill dots and language bars', cat: 'creative', accent: '#0d9488', tag: 'New' },
    { id: 'corporate', name: 'Corporate', desc: 'Tabbed headings, contact grid', cat: 'professional', accent: '#1d4ed8', tag: 'New' },
    { id: 'compact', name: 'Compact', desc: 'Two columns, fits a lot on one page', cat: 'simple', accent: '#334155', tag: 'ATS', ats: true },
    { id: 'modern', name: 'Modern', desc: 'Coloured sidebar with skills', cat: 'professional', accent: '#0f766e' },
    { id: 'executive', name: 'Executive', desc: 'Dark header for senior roles', cat: 'professional', accent: '#b45309' },
    { id: 'classic', name: 'Classic', desc: 'Timeless serif layout', cat: 'simple', accent: '#1e3a8a', tag: 'ATS', ats: true },
    { id: 'minimal', name: 'Minimal', desc: 'Clean, lots of white space', cat: 'simple', accent: '#111827', tag: 'ATS', ats: true },
    // ---- ATS-friendly collection: single reading order, standard headings, plain-text contact details ----
    { id: 'harvard', name: 'Harvard', desc: 'Traditional serif, the recruiter favourite', cat: 'simple', accent: '#7f1d1d', tag: 'ATS', ats: true },
    { id: 'nordic', name: 'Nordic', desc: 'Soft grey band, airy Scandinavian feel', cat: 'professional', accent: '#0f766e', tag: 'ATS', ats: true },
    { id: 'metro', name: 'Metro', desc: 'Headings with running rules, crisp sans', cat: 'professional', accent: '#2563eb', tag: 'ATS', ats: true },
    { id: 'ledger', name: 'Ledger', desc: 'Tinted section bars, very scannable', cat: 'professional', accent: '#0e7490', tag: 'ATS', ats: true },
    { id: 'monarch', name: 'Monarch', desc: 'Display serif name with a royal accent bar', cat: 'elegant', accent: '#6d28d9', tag: 'ATS', ats: true },
    { id: 'slate', name: 'Slate', desc: 'Confident dark header, clean body', cat: 'professional', accent: '#38bdf8', tag: 'ATS', ats: true },
    { id: 'fresh', name: 'Fresh', desc: 'Friendly pill headings, great for freshers', cat: 'creative', accent: '#059669', tag: 'ATS', ats: true },
    { id: 'pinnacle', name: 'Pinnacle', desc: 'Split header with a bold divider', cat: 'professional', accent: '#c2410c', tag: 'ATS', ats: true },
    { id: 'scholar', name: 'Scholar', desc: 'Academic CV with dotted leaders', cat: 'elegant', accent: '#1e40af', tag: 'ATS', ats: true },
    { id: 'swiss', name: 'Swiss', desc: 'Strict grid and heavy rules, design-led', cat: 'creative', accent: '#dc2626', tag: 'ATS', ats: true },
    { id: 'vertex', name: 'Vertex', desc: 'Full-height colour edge, initials badge', cat: 'creative', accent: '#9333ea', tag: 'ATS', ats: true },
    { id: 'horizon', name: 'Horizon', desc: 'Gradient-tint header, balanced columns', cat: 'creative', accent: '#0284c7', tag: 'ATS', ats: true },
    { id: 'banker', name: 'Banker', desc: 'Conservative and dense, for finance & law', cat: 'simple', accent: '#14532d', tag: 'ATS', ats: true },
    { id: 'chrono', name: 'Chrono', desc: 'Dates in their own column, easy to scan', cat: 'professional', accent: '#be185d', tag: 'ATS', ats: true },
    { id: 'essence', name: 'Essence', desc: 'Thin type, em-dash headings, pure minimal', cat: 'elegant', accent: '#475569', tag: 'ATS', ats: true },
  ];
  const CATEGORIES = [['all', 'All'], ['ats', 'ATS-friendly'], ['professional', 'Professional'], ['creative', 'Creative'], ['simple', 'Simple'], ['elegant', 'Elegant']];
  const COLORS = ['#4338ca', '#7c3aed', '#1d4ed8', '#0369a1', '#0f766e', '#10b981', '#a16207', '#c2410c', '#e11d48', '#111827'];

  const SAMPLE = {
    fullName: 'Priya Sharma',
    jobTitle: 'Senior Software Engineer',
    email: 'priya.sharma@email.com',
    phone: '+91 98765 43210',
    location: 'Pune, India',
    website: 'linkedin.com/in/priyasharma',
    summary: 'Software engineer with 6+ years of experience building web and mobile products used by millions. Strong in JavaScript, cloud and leading small teams to ship on time.',
    experience: [
      { role: 'Senior Software Engineer', company: 'TechNova Solutions', location: 'Pune', start: 'Jan 2022', end: 'Present', details: 'Led a team of 5 to rebuild the customer portal in React\nCut page load time by 45% through caching and code splitting\nMentored 3 junior engineers' },
      { role: 'Software Engineer', company: 'BrightApps Pvt Ltd', location: 'Bengaluru', start: 'Jul 2019', end: 'Dec 2021', details: 'Built REST APIs in Node.js serving 2M requests/day\nIntroduced automated testing, raising coverage to 80%' },
    ],
    education: [
      { degree: 'B.E. Computer Engineering', school: 'Savitribai Phule Pune University', start: '2015', end: '2019', score: 'CGPA 8.6' },
    ],
    skills: 'JavaScript:5, React:5, Node.js:4, TypeScript:4, SQL:4, AWS:3, Team Leadership:4',
    projects: [{ name: 'Expense Tracker App', link: 'github.com/priya/expense', details: 'Android + web app with 10k downloads' }],
    certifications: 'AWS Certified Developer – Associate\nScrum Master Certified',
    languages: 'English:5, Hindi:5, Marathi:4',
    dob: '14 Aug 1997', gender: 'Female', nationality: 'Indian', maritalStatus: 'Single',
    address: 'Flat 12, Shanti Nagar, Kothrud, Pune 411038',
    hobbies: 'Reading, Badminton, Travelling',
    declaration: 'I hereby declare that the information given above is true to the best of my knowledge.',
    place: 'Pune',
    customSections: [{ title: 'Achievements', content: 'Employee of the Year 2023 at TechNova\nWinner, Smart India Hackathon 2018' }],
  };

  // Section headings: the user can rename any of them (data.sectionTitles) and add custom sections.
  const DEFAULT_TITLES = { summary: 'Profile', experience: 'Experience', projects: 'Projects', education: 'Education', skills: 'Skills',
    certifications: 'Certifications', languages: 'Languages', hobbies: 'Hobbies', personal: 'Personal details', declaration: 'Declaration', contact: 'Contact' };
  const T = (d, key) => esc(String((d.sectionTitles || {})[key] || '').trim() || DEFAULT_TITLES[key]);

  // ---------- icons (Material-style, 24x24) ----------
  const ICONS = {
    mail: 'M20 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2zm0 4-8 5-8-5V6l8 5 8-5v2z',
    phone: 'M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1z',
    pin: 'M12 2a7 7 0 0 0-7 7c0 5.25 7 13 7 13s7-7.75 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z',
    link: 'M3.9 12a3.1 3.1 0 0 1 3.1-3.1h4V7H7a5 5 0 0 0 0 10h4v-1.9H7A3.1 3.1 0 0 1 3.9 12zM8 13h8v-2H8v2zm9-6h-4v1.9h4a3.1 3.1 0 0 1 0 6.2h-4V17h4a5 5 0 0 0 0-10z',
    summary: 'M12 12a5 5 0 1 0 0-10 5 5 0 0 0 0 10zm0 2c-3.33 0-10 1.67-10 5v3h20v-3c0-3.33-6.67-5-10-5z',
    experience: 'M10 4h4a2 2 0 0 1 2 2v1h4a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h4V6a2 2 0 0 1 2-2zm4 3V6h-4v1h4z',
    education: 'M12 3 1 9l11 6 9-4.91V17h2V9L12 3zM5 13.18v4L12 21l7-3.82v-4L12 17l-7-3.82z',
    projects: 'M9.4 16.6 4.8 12l4.6-4.6L8 6l-6 6 6 6 1.4-1.4zm5.2 0 4.6-4.6-4.6-4.6L16 6l6 6-6 6-1.4-1.4z',
    skills: 'M12 17.27 18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z',
    certifications: 'M12 1 3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4zm-2 16-4-4 1.41-1.41L10 14.17l6.59-6.59L18 9l-8 8z',
    languages: 'M12.87 15.07 10.33 12.56l.03-.03A17.52 17.52 0 0 0 14.07 6H17V4h-7V2H8v2H1v2h11.17C11.5 7.92 10.44 9.75 9 11.35 8.07 10.32 7.3 9.19 6.69 8h-2c.73 1.63 1.73 3.17 2.98 4.56l-5.09 5.02L4 19l5-5 3.11 3.11.76-2.04zM18.5 10h-2L12 22h2l1.12-3h4.75L21 22h2l-4.5-12zm-2.62 7 1.62-4.33L19.12 17h-3.24z',
    hobbies: 'M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5A5.5 5.5 0 0 1 7.5 3c1.74 0 3.41.81 4.5 2.09A6 6 0 0 1 16.5 3 5.5 5.5 0 0 1 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z',
    personal: 'M20 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2zM8 7.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM13 17H3v-1c0-1.67 3.33-2.5 5-2.5s5 .83 5 2.5v1zm8-3h-6v-2h6v2zm0-4h-6V8h6v2z',
    declaration: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6zm2 16H8v-2h8v2zm0-4H8v-2h8v2zm-3-5V3.5L18.5 9H13z',
    custom: 'M19 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2zm-5 14H7v-2h7v2zm3-4H7v-2h10v2zm0-4H7V7h10v2z',
  };
  ICONS.contact = ICONS.phone;
  const icon = (name, color, size = 14) => `<svg class="ico" width="${size}" height="${size}" viewBox="0 0 24 24"><path fill="${color}" d="${ICONS[name] || ICONS.custom}"/></svg>`;

  // ---------- colour helpers ----------
  const hexMix = (hex, other, pct) => '#' + [1, 3, 5].map((i) => {
    const a = parseInt(hex.slice(i, i + 2), 16), b = parseInt(other.slice(i, i + 2), 16);
    return Math.round(a * pct + b * (1 - pct)).toString(16).padStart(2, '0');
  }).join('');

  // ---------- building blocks ----------
  // h(title, key) returns the heading markup for the template.
  function blocks(d, h, o = {}) {
    const sec = (key, title, body, cls = '') => `<section class="s-${key} ${cls}">${h(title, key)}<div class="sec-body">${body}</div></section>`;
    const b = {};
    b.summary = d.summary ? sec('summary', T(d, 'summary'), `<p>${esc(d.summary)}</p>`) : '';
    const dc = (start, end, inner) => `<div class="item dc"><div class="dcol">${range(start, end)}</div><div class="dbody">${inner}</div></div>`;
    b.experience = has(d.experience) ? sec('experience', T(d, 'experience'), d.experience.map((e) => o.dateCol
      ? dc(e.start, e.end, `<b>${esc(e.role)}</b><div class="item-sub">${[e.company, e.location].filter(Boolean).map(esc).join(' · ')}</div>${bullets(e.details)}`) : `
      <div class="item">
        <div class="item-top"><b>${esc(e.role)}</b><span class="date">${range(e.start, e.end)}</span></div>
        <div class="item-sub">${[e.company, e.location].filter(Boolean).map(esc).join(' · ')}</div>
        ${bullets(e.details)}
      </div>`).join('')) : '';
    b.projects = has(d.projects) ? sec('projects', T(d, 'projects'), d.projects.map((p) => `
      <div class="item">
        <div class="item-top"><b>${esc(p.name)}</b><span class="date">${esc(p.link)}</span></div>
        ${bullets(p.details)}
      </div>`).join('')) : '';
    b.education = has(d.education) ? sec('education', T(d, 'education'), d.education.map((e) => o.dateCol
      ? dc(e.start, e.end, `<b>${esc(e.degree)}</b><div class="item-sub">${[e.school, e.score].filter(Boolean).map(esc).join(' · ')}</div>`) : `
      <div class="item">
        <div class="item-top"><b>${esc(e.degree)}</b><span class="date">${range(e.start, e.end)}</span></div>
        <div class="item-sub">${[e.school, e.score].filter(Boolean).map(esc).join(' · ')}</div>
      </div>`).join('')) : '';
    b.custom = (Array.isArray(d.customSections) ? d.customSections : [])
      .filter((c) => String(c.title || '').trim() || String(c.content || '').trim())
      .map((c) => { const l = lines(c.content); return sec('custom', esc(c.title || 'Section'), l.length > 1 ? bullets(c.content) : `<p>${esc(l[0] || '')}</p>`); }).join('');

    const sk = skills(d.skills);
    const mode = o.skills || 'text';
    b.skills = sk.length ? sec('skills', T(d, 'skills'),
      mode === 'chips' ? `<div class="chips">${sk.map((s) => `<span>${esc(s.name)}</span>`).join('')}</div>`
      : mode === 'bars' ? sk.map((s) => `<div class="bar-row"><span>${esc(s.name)}</span><div class="bar"><i style="width:${s.level * 20}%"></i></div></div>`).join('')
      : mode === 'dots' ? sk.map((s) => `<div class="dot-row"><span>${esc(s.name)}</span><span class="dots">${[1, 2, 3, 4, 5].map((n) => `<i class="${n <= s.level ? 'on' : ''}"></i>`).join('')}</span></div>`).join('')
      : `<p>${sk.map((s) => esc(s.name)).join(' · ')}</p>`) : '';

    const lg = skills(d.languages);
    b.languages = lg.length ? sec('languages', T(d, 'languages'),
      o.languages === 'bars' ? lg.map((s) => `<div class="bar-row"><span>${esc(s.name)}</span><div class="bar"><i style="width:${s.level * 20}%"></i></div></div>`).join('')
      : o.languages === 'chips' ? `<div class="chips">${lg.map((s) => `<span>${esc(s.name)}</span>`).join('')}</div>`
      : `<p>${lg.map((s) => esc(s.name)).join(', ')}</p>`) : '';

    b.certifications = lines(d.certifications).length ? sec('certifications', T(d, 'certifications'), bullets(d.certifications)) : '';
    b.hobbies = list(d.hobbies).length ? sec('hobbies', T(d, 'hobbies'),
      o.hobbies === 'chips' ? `<div class="chips">${list(d.hobbies).map((x) => `<span>${esc(x)}</span>`).join('')}</div>` : `<p>${list(d.hobbies).map(esc).join(', ')}</p>`) : '';
    const PERSONAL = [['dob', 'Date of birth'], ['gender', 'Gender'], ['nationality', 'Nationality'], ['maritalStatus', 'Marital status'], ['address', 'Address']];
    const rows = PERSONAL.filter(([k]) => String(d[k] || '').trim());
    b.personal = rows.length ? sec('personal', T(d, 'personal'), `<table class="pd">${rows.map(([k, l]) => `<tr><td>${l}</td><td>${esc(d[k])}</td></tr>`).join('')}</table>`) : '';
    b.declaration = String(d.declaration || '').trim() ? sec('declaration', T(d, 'declaration'), `<p>${esc(d.declaration)}</p>
      <div class="sign"><span>Place: ${esc(d.place || '')}</span><span>${esc(d.fullName || '')}</span></div>`, 'decl') : '';
    b.join = (...keys) => keys.map((k) => b[k]).join('');
    return b;
  }

  // Only a complete base64 image data URL is used (nothing that could close the attribute or load from elsewhere).
  const photo = (d, cls = 'photo') => typeof d.photo === 'string' && /^data:image\/(png|jpe?g|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(d.photo) ? `<img class="${cls}" src="${esc(d.photo)}" alt="">` : '';
  const avatar = (d, cls = 'avatar') => photo(d, cls) || `<div class="${cls} initials">${esc(initials(d))}</div>`;
  const CONTACT = [['email', 'mail'], ['phone', 'phone'], ['location', 'pin'], ['website', 'link']];
  const contacts = (d, color, size = 13) => CONTACT.filter(([k]) => String(d[k] || '').trim())
    .map(([k, ic]) => `<div class="ci">${color ? icon(ic, color, size) : ''}<span>${esc(d[k])}</span></div>`).join('');
  const name = (d) => esc(d.fullName) || 'Your Name';
  const ctext = (d, sep) => CONTACT.map(([k]) => d[k]).filter(Boolean).map(esc).join(sep);
  const ALL = ['summary', 'experience', 'projects', 'education', 'custom', 'skills', 'certifications', 'languages', 'hobbies', 'personal', 'declaration'];
  const MAIN = ['summary', 'experience', 'projects', 'education', 'custom'];
  const SIDE = ['skills', 'certifications', 'languages', 'hobbies'];

  // ---------- templates ----------
  const R = {
    classic(d) {
      const b = blocks(d, (t) => `<h2>${t}</h2>`);
      return `
        <header>${photo(d)}<h1>${name(d)}</h1><div class="title">${esc(d.jobTitle)}</div>
        <div class="contact">${CONTACT.map(([k]) => d[k]).filter(Boolean).map(esc).join('<i>|</i>')}</div></header>
        ${b.join('summary', 'experience', 'projects', 'education', 'custom', 'skills', 'certifications', 'languages', 'hobbies', 'personal', 'declaration')}`;
    },
    modern(d, c) {
      const h = (t) => `<h2>${t}</h2>`;
      const side = blocks(d, h, { skills: 'chips', languages: 'bars' });
      const b = blocks(d, h);
      return `
        <aside>
          ${avatar(d)}
          <h1>${name(d)}</h1><div class="title">${esc(d.jobTitle)}</div>
          <section>${h(T(d, 'contact'))}${contacts(d, '#ffffff')}</section>
          ${side.join('skills', 'languages', 'certifications', 'hobbies')}
        </aside>
        <div class="main">${b.join('summary', 'experience', 'projects', 'education', 'custom', 'personal', 'declaration')}</div>`;
    },
    minimal(d) {
      const b = blocks(d, (t) => `<h2>${t}</h2>`);
      return `
        <header>${photo(d)}<div><h1>${name(d)}</h1><div class="title">${esc(d.jobTitle)}</div>
        <div class="contact">${CONTACT.map(([k]) => d[k]).filter(Boolean).map(esc).join(' &nbsp;·&nbsp; ')}</div></div></header>
        ${b.join('summary', 'experience', 'projects', 'education', 'custom', 'skills', 'certifications', 'languages', 'hobbies', 'personal', 'declaration')}`;
    },
    executive(d, c) {
      const b = blocks(d, (t) => `<h2><span>${t}</span></h2>`, { skills: 'chips' });
      return `
        <header>${photo(d)}<div style="flex:1"><h1>${name(d)}</h1><div class="title">${esc(d.jobTitle)}</div></div>
        <div class="contact">${contacts(d, c.a40, 12)}</div></header>
        <div class="body">${b.join('summary', 'experience', 'projects', 'education', 'custom')}
          <div class="two">${b.join('skills', 'certifications', 'languages', 'hobbies')}</div>${b.join('personal', 'declaration')}</div>`;
    },
    aurora(d, c) {
      const h = (t, k) => `<h2>${icon(k, c.accent, 15)}${t}</h2>`;
      const b = blocks(d, h);
      const s = blocks(d, h, { skills: 'chips', languages: 'bars', hobbies: 'chips' });
      return `
        <header class="hero"><div class="blob b1"></div><div class="blob b2"></div><div class="blob b3"></div>
          <div class="hero-in">${avatar(d)}<div><h1>${name(d)}</h1><div class="title">${esc(d.jobTitle)}</div></div></div>
        </header>
        <div class="contactbar">${contacts(d, c.accent)}</div>
        <div class="cols">
          <div class="main">${b.join('summary', 'experience', 'projects', 'education', 'custom', 'personal', 'declaration')}</div>
          <aside>${s.join('skills', 'languages', 'certifications', 'hobbies')}</aside>
        </div>`;
    },
    timeline(d, c) {
      const b = blocks(d, (t) => `<h2>${t}</h2>`, { skills: 'chips', languages: 'chips' });
      return `
        <header>
          <div class="who">${photo(d)}<div><h1>${name(d)}</h1><div class="title">${esc(d.jobTitle)}</div></div></div>
          <div class="contact">${contacts(d, c.accent)}</div>
        </header>
        <div class="body">
          ${b.join('summary', 'experience', 'education', 'projects', 'custom')}
          <div class="two">${b.join('skills', 'languages', 'certifications', 'hobbies')}</div>
          ${b.join('personal', 'declaration')}
        </div>`;
    },
    coder(d, c) {
      const h = (t) => `<h2><i>//</i> ${t}</h2>`;
      const side = blocks(d, h, { skills: 'bars', languages: 'bars', hobbies: 'chips' });
      const b = blocks(d, h);
      return `
        <aside>
          ${avatar(d)}
          <h1>${name(d)}</h1><div class="title">&lt;${esc(d.jobTitle || 'Developer')} /&gt;</div>
          <section>${h(T(d, 'contact'))}${contacts(d, c.accent, 12)}</section>
          ${side.join('skills', 'languages', 'hobbies')}
        </aside>
        <div class="main">${b.join('summary', 'experience', 'projects', 'education', 'certifications', 'custom', 'personal', 'declaration')}</div>`;
    },
    elegant(d) {
      const b = blocks(d, (t) => `<h2><span>${t}</span></h2>`);
      return `
        <header>
          ${photo(d, 'photo') || `<div class="mono"><span>${esc(initials(d))}</span></div>`}
          <h1>${name(d)}</h1><div class="title">${esc(d.jobTitle)}</div>
          <div class="contact">${CONTACT.map(([k]) => d[k]).filter(Boolean).map(esc).join('<i>◆</i>')}</div>
        </header>
        ${b.join('summary', 'experience', 'projects', 'education', 'custom')}
        <div class="two">${b.join('skills', 'languages', 'certifications', 'hobbies')}</div>
        ${b.join('personal', 'declaration')}`;
    },
    bold(d, c) {
      let n = 0;
      const b = blocks(d, (t) => `<h2><b>${String(++n).padStart(2, '0')}</b>${t}</h2>`, { skills: 'bars', languages: 'chips' });
      const parts = String(d.fullName || 'Your Name').trim().split(/\s+/);
      const first = esc(parts.shift() || ''), rest = esc(parts.join(' '));
      return `
        <header>
          <div class="block"><h1>${first}<br><span>${rest}</span></h1></div>
          <div class="meta">${photo(d)}<div class="title">${esc(d.jobTitle)}</div><div class="contact">${contacts(d, c.accent)}</div></div>
        </header>
        <div class="body">
          ${b.join('summary', 'experience', 'projects', 'education', 'custom')}
          <div class="two">${b.join('skills', 'languages', 'certifications', 'hobbies')}</div>
          ${b.join('personal', 'declaration')}
        </div>`;
    },
    infographic(d, c) {
      const h = (t, k) => `<h2><span class="ib">${icon(k, '#ffffff', 13)}</span>${t}</h2>`;
      const side = blocks(d, h, { skills: 'dots', languages: 'bars', hobbies: 'chips' });
      const b = blocks(d, h);
      return `
        <div class="main">
          <header><h1>${name(d)}</h1><div class="title">${esc(d.jobTitle)}</div></header>
          ${b.join('summary', 'experience', 'projects', 'education', 'custom', 'declaration')}
        </div>
        <aside>
          ${avatar(d)}
          <section>${h(T(d, 'contact'), 'contact')}${contacts(d, c.accent)}</section>
          ${side.join('skills', 'languages', 'certifications', 'hobbies', 'personal')}
        </aside>`;
    },
    corporate(d, c) {
      const b = blocks(d, (t) => `<h2><span>${t}</span></h2>`, { skills: 'chips', languages: 'chips' });
      return `
        <div class="band"></div>
        <header>
          <div><h1>${name(d)}</h1><div class="title">${esc(d.jobTitle)}</div>
          <div class="contact">${contacts(d, c.accent)}</div></div>
          ${photo(d)}
        </header>
        <div class="body">
          ${b.join('summary', 'experience', 'projects', 'education', 'custom')}
          <div class="two">${b.join('skills', 'languages', 'certifications', 'hobbies')}</div>
          ${b.join('personal', 'declaration')}
        </div>`;
    },
    compact(d) {
      const b = blocks(d, (t) => `<h2>${t}</h2>`);
      return `
        <header><div><h1>${name(d)}</h1><div class="title">${esc(d.jobTitle)}</div></div>
          <div class="contact">${CONTACT.map(([k]) => d[k]).filter(Boolean).map(esc).join('<br>')}</div></header>
        <div class="cols">
          <div>${b.join('summary', 'experience', 'projects', 'custom')}</div>
          <div>${b.join('education', 'skills', 'certifications', 'languages', 'hobbies', 'personal')}</div>
        </div>
        ${b.declaration}`;
    },
  };

  // ---------- ATS-friendly collection ----------
  Object.assign(R, {
    harvard(d) {
      const b = blocks(d, (t) => `<h2>${t}</h2>`);
      return `<header><h1>${name(d)}</h1><div class="title">${esc(d.jobTitle)}</div><div class="contact">${ctext(d, ' &nbsp;|&nbsp; ')}</div></header>${b.join(...ALL)}`;
    },
    nordic(d) {
      const b = blocks(d, (t) => `<h2>${t}</h2>`, { skills: 'chips' });
      return `<header>${photo(d)}<div class="who"><h1>${name(d)}</h1><div class="title">${esc(d.jobTitle)}</div></div><div class="contact">${ctext(d, '<br>')}</div></header>
        <div class="body">${b.join(...ALL)}</div>`;
    },
    metro(d) {
      const b = blocks(d, (t) => `<h2><span>${t}</span></h2>`);
      return `<header><div><h1>${name(d)}</h1><div class="title">${esc(d.jobTitle)}</div></div><div class="contact">${ctext(d, '<br>')}</div></header>${b.join(...ALL)}`;
    },
    ledger(d) {
      const b = blocks(d, (t) => `<h2>${t}</h2>`);
      return `<header><h1>${name(d)}</h1><div class="title">${esc(d.jobTitle)}</div><div class="contact">${ctext(d, ' · ')}</div></header>${b.join(...ALL)}`;
    },
    monarch(d) {
      const b = blocks(d, (t) => `<h2>${t}</h2>`);
      return `<div class="crown"></div><header>${photo(d)}<div><h1>${name(d)}</h1><div class="title">${esc(d.jobTitle)}</div><div class="contact">${ctext(d, ' · ')}</div></div></header>
        <div class="body">${b.join(...ALL)}</div>`;
    },
    slate(d) {
      const b = blocks(d, (t) => `<h2>${t}</h2>`);
      return `<header><h1>${name(d)}</h1><div class="title">${esc(d.jobTitle)}</div><div class="contact">${ctext(d, '<i>/</i>')}</div></header><div class="body">${b.join(...ALL)}</div>`;
    },
    fresh(d) {
      const b = blocks(d, (t) => `<h2><span>${t}</span></h2>`, { skills: 'chips', hobbies: 'chips' });
      return `<header><h1>${name(d)}</h1><div class="title">${esc(d.jobTitle)}</div><div class="contact">${ctext(d, ' • ')}</div></header>${b.join(...ALL)}`;
    },
    pinnacle(d) {
      const b = blocks(d, (t) => `<h2>${t}</h2>`);
      return `<header><div class="left"><h1>${name(d)}</h1><div class="title">${esc(d.jobTitle)}</div></div><div class="contact">${ctext(d, '<br>')}</div></header>${b.join(...ALL)}`;
    },
    scholar(d) {
      const b = blocks(d, (t) => `<h2><span>${t}</span></h2>`);
      return `<header><h1>${name(d)}</h1><div class="title">${esc(d.jobTitle)}</div><div class="contact">${ctext(d, ' · ')}</div></header>${b.join(...ALL)}`;
    },
    swiss(d) {
      const b = blocks(d, (t) => `<h2>${t}</h2>`);
      return `<header><h1>${name(d)}<i>.</i></h1><div class="title">${esc(d.jobTitle)}</div><div class="contact">${ctext(d, '<br>')}</div></header>${b.join(...ALL)}`;
    },
    vertex(d) {
      const b = blocks(d, (t) => `<h2>${t}</h2>`, { skills: 'chips' });
      return `<div class="edge"></div><header>${photo(d) || `<div class="badge-i">${esc(initials(d))}</div>`}<div><h1>${name(d)}</h1><div class="title">${esc(d.jobTitle)}</div><div class="contact">${ctext(d, ' · ')}</div></div></header>
        <div class="body">${b.join(...ALL)}</div>`;
    },
    horizon(d) {
      const b = blocks(d, (t) => `<h2>${t}</h2>`);
      return `<header>${photo(d)}<h1>${name(d)}</h1><div class="title">${esc(d.jobTitle)}</div><div class="contact">${ctext(d, ' · ')}</div></header>
        <div class="cols"><div class="main">${b.join(...MAIN, 'declaration')}</div><div class="side">${b.join(...SIDE, 'personal')}</div></div>`;
    },
    banker(d) {
      const b = blocks(d, (t) => `<h2>${t}</h2>`);
      return `<header><h1>${name(d)}</h1><div class="row2"><span class="title">${esc(d.jobTitle)}</span><span class="contact">${ctext(d, ' | ')}</span></div></header>${b.join(...ALL)}`;
    },
    chrono(d) {
      const b = blocks(d, (t) => `<h2>${t}</h2>`, { dateCol: true });
      return `<header><h1>${name(d)}</h1><div class="title">${esc(d.jobTitle)}</div><div class="contact">${ctext(d, ' · ')}</div></header>${b.join(...ALL)}`;
    },
    essence(d) {
      const b = blocks(d, (t) => `<h2>— ${t}</h2>`);
      return `<header><h1>${name(d)}</h1><div class="title">${esc(d.jobTitle)}</div><div class="contact">${ctext(d, ' &nbsp;&nbsp; ')}</div></header>${b.join(...ALL)}`;
    },
  });

  function renderResume(data, template = 'aurora', opts = {}) {
    const d = data || {};
    const t = R[template] ? template : 'aurora';
    const def = TEMPLATES.find((x) => x.id === t).accent;
    const accent = /^#[0-9a-f]{6}$/i.test(d.accent || '') ? d.accent : def;
    const c = { accent, a12: hexMix(accent, '#ffffff', 0.12), a20: hexMix(accent, '#ffffff', 0.2), a40: hexMix(accent, '#ffffff', 0.4), dark: hexMix(accent, '#000000', 0.55) };
    const mark = opts.watermark ? '<div class="wm">Ownix O · PREVIEW</div>' : '';
    return `<div class="resume tpl-${t}" style="--accent:${accent};--accent-12:${c.a12};--accent-20:${c.a20};--accent-40:${c.a40};--accent-dark:${c.dark}">${R[t](d, c)}${mark}</div>`;
  }

  // Download price levels, cheapest first: level 1 = the lowest price set in the Control panel, each next level
  // adds the "difference per level". A template's level is its category; categories listed together share a price
  // (Simple and Elegant cost the same, the lowest price).
  const PRICE_LEVELS = [['simple', 'elegant'], ['professional'], ['creative']];
  window.ResumeTemplates = { TEMPLATES, CATEGORIES, COLORS, SAMPLE, DEFAULT_TITLES, PRICE_LEVELS, renderResume };
})();
