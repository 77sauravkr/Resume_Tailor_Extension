// skill-gap.js - which skills the tracked jobs ask for most, and which of them the resume does not show.
// Pure function (no chrome.* calls, no AI): it counts skills found in the text of each tracked job.
(function (root) {
  // apps: tracker rows. history: saved tailored resumes (older rows only have the job text there).
  // termsIn(text) -> skills in a text. has(skill) -> is it on the resume. state(skill) -> "used" | "learned" | "".
  function report({ apps = [], history = [], termsIn, has, state = () => "" }) {
    const count = new Map();
    let counted = 0;
    for (const a of apps) {
      const jd = history.find(h => h.id === a.resumeId)?.jd || "";
      const skills = Array.isArray(a.jobSkills) && a.jobSkills.length ? a.jobSkills : jd ? termsIn(jd) : [];
      if (!skills.length) continue;
      counted++;
      for (const s of new Set(skills)) {
        if (!count.has(s)) count.set(s, []);
        count.get(s).push(a.company || a.role || "a job");
      }
    }
    const rows = [...count].map(([skill, jobs]) => ({ skill, jobs: jobs.length, percent: Math.round(100 * jobs.length / counted), companies: [...new Set(jobs)], state: state(skill), has: has(skill) }))
      .sort((a, b) => b.jobs - a.jobs || a.skill.localeCompare(b.skill));
    return { total: apps.length, counted, uncounted: apps.length - counted, missing: rows.filter(r => !r.has), have: rows.filter(r => r.has) };
  }
  const api = { report };
  root.AegisSkillGap = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
