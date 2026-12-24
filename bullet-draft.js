// bullet-draft.js - "Write a line about it": turns the user's own few words into a resume bullet and adds it to that job or project.
// Pure functions (no chrome.* calls). Nothing is added until the user presses Add.
(function (root) {
  if (typeof module !== "undefined" && module.exports && !root.AegisSkills) require("./skill-uses.js");
  const clean = v => String(v || "").replace(/\*\*/g, "").replace(/\s+/g, " ").trim();
  const linesOf = v => (Array.isArray(v) ? v : String(v || "").split(/\r?\n/)).map(clean).filter(Boolean);

  // The user's words as a bullet: capital first letter, and a full stop only when the other bullets of that entry have one.
  function tidy(text, siblings = []) {
    let t = clean(text).replace(/^[-•*·]\s*/, "").replace(/[\s.;,]+$/, "");
    if (!t) return "";
    t = t[0].toUpperCase() + t.slice(1);
    const s = linesOf(siblings), dots = s.filter(b => /\.$/.test(b)).length;
    return s.length && dots * 2 >= s.length ? t + "." : t;
  }

  // Position of a place among entries. The same matching rules as skill-uses.js.
  const at = (jobs, projects, place) => root.AegisSkills.find({ experience: jobs, projects }, { [root.AegisSkills.key("x")]: { places: [place] } }, "x")[0] || null;
  const change = (list, text, remove) => {
    const has = list.some(b => clean(b) === clean(text));
    return remove ? list.filter(b => clean(b) !== clean(text)) : has ? list : [...list, clean(text)];
  };

  // Resume shape: { experience: [{ role, company, bullets: [] }], projects: [{ title, bullets: [] }] }. Returns a copy, or null.
  function inResume(resume, place, text, remove = false) {
    const hit = at(resume?.experience || [], resume?.projects || [], place);
    if (!hit || !clean(text)) return null;
    const out = JSON.parse(JSON.stringify(resume)), e = out[hit.kind === "project" ? "projects" : "experience"][hit.i];
    e.bullets = change(e.bullets || [], text, remove);
    return out;
  }
  // Profile shape: work[].description and resume.projects[].bullets hold one bullet per line.
  function inProfile(profile, place, text, remove = false) {
    const work = profile?.work || [], projects = profile?.resume?.projects || [];
    const hit = at(work.map(w => ({ role: w.title, company: w.company })), projects, place);
    if (!hit || !clean(text)) return null;
    const out = JSON.parse(JSON.stringify(profile));
    if (hit.kind === "project") { const x = out.resume.projects[hit.i]; x.bullets = change(linesOf(x.bullets), text, remove).join("\n"); }
    else { const w = out.work[hit.i]; w.description = change(linesOf(w.description), text, remove).join("\n"); }
    return out;
  }
  // The bullets a place already has.
  const bulletsAt = (resume, place) => { const h = at(resume?.experience || [], resume?.projects || [], place); return h ? resume[h.kind === "project" ? "projects" : "experience"][h.i].bullets || [] : []; };

  const api = { tidy, inResume, inProfile, bulletsAt };
  root.AegisBulletDraft = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
