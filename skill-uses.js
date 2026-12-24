// skill-uses.js - remembers where the user really used a skill: which job, which project, or "only learned it".
// Pure functions (no chrome.* calls). Stored in chrome.storage.local as "skillUses", in the user's own browser.
// Tailoring writes a tool into a job or project only when the user said they used it there.
(function (root) {
  const clean = v => String(v || "").replace(/\s+/g, " ").trim();
  const low = v => clean(v).toLowerCase();
  // "Node.js", "NodeJS" and "node" are one skill.
  const key = t => { const k = low(t), short = k.replace(/\.?js$/, ""); return "s:" + (short.length > 1 ? short : k); };

  // Every job and project on the resume, as something the user can tap.
  function places(resume) {
    const jobs = (resume?.experience || []).filter(e => clean(e.company || e.role));
    const count = c => jobs.filter(e => low(e.company) === low(c)).length;
    return [
      ...jobs.map(e => ({ kind: "experience", name: clean(e.company || e.role), role: clean(e.role), label: clean(e.company) ? (count(e.company) > 1 ? `${clean(e.company)} (${clean(e.role)})` : clean(e.company)) : clean(e.role) })),
      ...(resume?.projects || []).filter(p => clean(p.title)).map(p => ({ kind: "project", name: clean(p.title), role: "", label: clean(p.title) }))
    ];
  }

  const get = (uses, term) => (uses && Object.prototype.hasOwnProperty.call(uses, key(term)) ? uses[key(term)] : null);
  const samePlace = (a, b) => a.kind === b.kind && low(a.name) === low(b.name) && low(a.role) === low(b.role);
  const state = (uses, term) => { const u = get(uses, term); return !u ? "" : u.places?.length ? "used" : u.learned ? "learned" : ""; };

  // Tap a place on or off. A skill that was used somewhere is no longer "only learned".
  function togglePlace(uses, term, place, now = Date.now()) {
    const cur = get(uses, term)?.places || [];
    const on = cur.some(p => samePlace(p, place));
    const next = on ? cur.filter(p => !samePlace(p, place)) : [...cur, { kind: place.kind, name: clean(place.name), role: clean(place.role) }];
    const out = { ...(uses || {}) };
    if (next.length) out[key(term)] = { term: clean(term), learned: false, places: next, at: now }; else delete out[key(term)];
    return out;
  }
  function toggleLearned(uses, term, now = Date.now()) {
    const out = { ...(uses || {}) };
    if (state(uses, term) === "learned") delete out[key(term)]; else out[key(term)] = { term: clean(term), learned: true, places: [], at: now };
    return out;
  }

  // Positions in this resume where the user used the skill. A changed job title still matches when the company is on the resume once.
  function find(resume, uses, term) {
    const used = get(uses, term)?.places || [], hits = [];
    const jobs = resume?.experience || [], projects = resume?.projects || [];
    for (const p of used) {
      if (p.kind === "project") projects.forEach((x, i) => { if (low(x.title) === low(p.name)) hits.push({ kind: "project", i }); });
      else {
        const at = jobs.map((e, i) => ({ e, i })).filter(({ e }) => low(e.company || e.role) === low(p.name));
        const exact = at.filter(({ e }) => low(e.role) === low(p.role));
        (exact.length ? exact : at.length === 1 ? at : []).forEach(({ i }) => hits.push({ kind: "experience", i }));
      }
    }
    return hits.filter((h, i) => hits.findIndex(x => x.kind === h.kind && x.i === h.i) === i);
  }

  const api = { key, places, get, state, samePlace, togglePlace, toggleLearned, find };
  root.AegisSkills = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
