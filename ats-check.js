// ats-check.js - compares what a reader gets out of the finished PDF with what the resume says.
// Pure function. The PDF is read back with the same reader the resume import uses, so it works like a simple ATS.
(function (root) {
  const flat = t => String(t || "").replace(/\*\*/g, "").replace(/[\u2010-\u2015]/g, "-").replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"').replace(/\uFB01/g, "fi").replace(/\uFB02/g, "fl").replace(/\u20B9\s*/g, "Rs. ").replace(/--+/g, "-").toLowerCase();
  const squeeze = t => flat(t).replace(/[^a-z0-9+#%]/g, "");        // line breaks and spacing do not matter
  const digits = t => String(t || "").replace(/\D/g, "");
  const list = (items, max = 6) => items.slice(0, max).join(", ") + (items.length > max ? ` and ${items.length - max} more` : "");

  // hidden: bullets the page left out to fit one sheet. They are missing on purpose, so they are named apart.
  // file: { text, links, pages }. parsed: what the import reader understood from that text.
  function check(resume, file, parsed, hidden = []) {
    const all = squeeze(file.text), has = t => !squeeze(t) || all.includes(squeeze(t)), rows = [];
    const add = (name, level, detail) => rows.push({ name, level, detail });
    const field = (name, want, got, same) => {
      if (!want) add(name, "warn", "Your resume has none.");
      else if (same(got, want)) add(name, "ok", got);
      else if (has(want)) add(name, "warn", `It is in the PDF, but a simple reader ${got ? `takes "${got}" instead` : "does not pick it out"}.`);
      else add(name, "bad", `"${want}" cannot be read from the PDF.`);
    };
    const eq = (a, b) => !!a && squeeze(a) === squeeze(b), per = parsed?.personal || {}, contact = resume.contact || {};
    field("Name", resume.name, [per.firstName, per.lastName].filter(Boolean).join(" "), eq);
    field("Email", contact.email, per.email, eq);
    field("Phone", contact.phone, [per.countryCode, per.phone].filter(Boolean).join(" "), (a, b) => digits(a).length > 6 && digits(b).endsWith(digits(a).slice(-10)));

    // Jobs and education: every one must be found, with its dates.
    const group = (name, want, got, title, sub) => {
      if (!want.length) return;
      const lost = [], loose = [];
      for (const w of want) {
        if (![title(w), sub(w), w.date].every(has)) { lost.push(title(w) || sub(w)); continue; }
        const hit = (got || []).find(g => (eq(g.name, title(w)) || squeeze(g.name).includes(squeeze(title(w))) || eq(g.org, sub(w))) && (g.start || !w.date));
        if (!hit) loose.push(title(w) || sub(w));
      }
      if (lost.length) add(name, "bad", `Text missing or changed: ${list(lost)}.`);
      else if (loose.length) add(name, "warn", `Readable, but a simple reader does not match the dates or title for: ${list(loose)}.`);
      else add(name, "ok", `${want.length} of ${want.length} read with dates.`);
    };
    group("Work experience", resume.experience || [], (parsed?.work || []).map(w => ({ name: w.title, org: w.company, start: w.start })), w => w.role, w => w.company);
    group("Education", resume.education || [], (parsed?.education || []).map(e => ({ name: e.school, org: [e.degree, e.major].filter(Boolean).join(" in "), start: e.start || e.end })), e => e.institution, e => e.degree);

    const skills = (resume.skills || []).flatMap(s => String(s.items || "").split(/,(?![^(]*\))/)).map(s => s.trim()).filter(Boolean), noSkill = skills.filter(s => !has(s));
    if (skills.length) add("Skills", noSkill.length ? "bad" : (parsed?.skillGroups || []).length ? "ok" : "warn", noSkill.length ? `Cannot be read: ${list(noSkill)}.` : (parsed?.skillGroups || []).length ? `${skills.length} of ${skills.length} read.` : "Readable, but the Skills heading is not recognised.");
    const lines = [...(resume.experience || []), ...(resume.projects || [])].flatMap(e => e.bullets || []).filter(b => squeeze(b) && !hidden.some(h => squeeze(h) === squeeze(b))), noLine = lines.filter(b => !has(b));
    if (lines.length) add("Bullet points", noLine.length ? "bad" : "ok", noLine.length ? `${noLine.length} of ${lines.length} not read in full. First: "${flat(noLine[0]).slice(0, 60)}…"` : `${lines.length} of ${lines.length} read in full.`);
    if (hidden.length) add("Left out", "warn", `${hidden.length} line${hidden.length === 1 ? " was" : "s were"} hidden to fit one page. First: "${flat(hidden[0]).slice(0, 60)}…"`);
    add("Pages", file.pages === 1 ? "ok" : "warn", file.pages === 1 ? "1 page." : `${file.pages} pages.`);
    const odd = (String(file.text).match(/[\uFFFD\u25A1]|\w\?\w/g) || []).length;
    if (odd) add("Characters", "warn", `${odd} character${odd === 1 ? "" : "s"} could not be read.`);
    return { rows, ok: rows.filter(r => r.level === "ok").length, total: rows.length };
  }
  const api = { check };
  root.AegisAtsCheck = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
