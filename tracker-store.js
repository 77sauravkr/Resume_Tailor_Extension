// tracker-store.js - application tracker + tailored resume history.
// Pure functions (no chrome.* calls) so they run in the service worker, the tracker page and Node tests.
// Everything lives in chrome.storage.local, in the user's own browser.
(function (root) {
  const STATUSES = ["Saved", "Applied", "Interview", "Offer", "Rejected"];
  const MAX_HISTORY = 30;   // versions kept per browser, not counting ones an application still uses
  const HARD_LIMIT = 100;   // absolute ceiling so storage stays small

  const clean = v => String(v || "").replace(/\s+/g, " ").trim();
  const jobKey = (company, role) => (clean(company) + "|" + clean(role)).toLowerCase();
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  // Called after a resume is tailored: adds a history version and creates/updates the application row.
  // An existing row keeps its status, notes and applied date; only the resume link and score change.
  function recordTailored(state, { company, role, url, score, data, now = Date.now() }) {
    const applications = (state.applications || []).slice();
    const history = (state.resumeHistory || []).slice();
    const id = newId();
    history.unshift({ id, company: clean(company), role: clean(role), url: url || "", score: score ?? null, at: now, data });
    const key = jobKey(company, role);
    const at = key !== "|" ? applications.findIndex(a => jobKey(a.company, a.role) === key) : -1;
    if (at >= 0) applications[at] = { ...applications[at], resumeId: id, score: score ?? applications[at].score, url: url || applications[at].url, updatedAt: now };
    else applications.unshift({ id: newId(), company: clean(company), role: clean(role), url: url || "", status: "Saved", score: score ?? null, resumeId: id, notes: "", createdAt: now, updatedAt: now, appliedAt: null });
    // Keep the newest versions; never drop a version an application row still points to.
    const pinned = new Set(applications.map(a => a.resumeId));
    let extra = history.length - MAX_HISTORY;
    for (let i = history.length - 1; i >= 0 && extra > 0; i--) {
      if (!pinned.has(history[i].id)) { history.splice(i, 1); extra--; }
    }
    // Absolute ceiling: drop the oldest versions and unlink any row that pointed to them.
    while (history.length > HARD_LIMIT) { const gone = history.pop(); applications.forEach((a, i) => { if (a.resumeId === gone.id) applications[i] = { ...a, resumeId: null }; }); }
    return { applications, resumeHistory: history, historyId: id };
  }

  // Status change. Moving to "Applied" stamps the date (once); going back to "Saved" clears it.
  function setStatus(applications, id, status, now = Date.now()) {
    if (!STATUSES.includes(status)) return applications;
    return applications.map(a => a.id !== id ? a : {
      ...a, status, updatedAt: now,
      appliedAt: status === "Saved" ? null : (a.appliedAt || now)
    });
  }

  // Deleting an application never deletes its resume version; history is managed on its own.
  const removeApplication = (applications, id) => applications.filter(a => a.id !== id);
  const removeHistory = (history, id) => history.filter(h => h.id !== id);

  const api = { STATUSES, MAX_HISTORY, HARD_LIMIT, jobKey, recordTailored, setStatus, removeApplication, removeHistory };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.AegisTracker = api;
})(typeof self !== "undefined" ? self : this);
