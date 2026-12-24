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
  function recordTailored(state, { company, role, url, score, data, baseId = "", jd = "", jobSkills = [], now = Date.now() }) {
    const applications = (state.applications || []).slice();
    const history = (state.resumeHistory || []).slice();
    const id = newId();
    history.unshift({ id, company: clean(company), role: clean(role), url: url || "", score: score ?? null, at: now, baseId: baseId || "", jd: jd || "", data });
    const key = jobKey(company, role);
    const at = key !== "|" ? applications.findIndex(a => jobKey(a.company, a.role) === key) : -1;
    if (at >= 0) applications[at] = { ...applications[at], resumeId: id, score: score ?? applications[at].score, url: url || applications[at].url, ...(jobSkills.length ? { jobSkills } : {}), updatedAt: now };
    else applications.unshift({ id: newId(), company: clean(company), role: clean(role), url: url || "", status: "Saved", score: score ?? null, resumeId: id, notes: "", createdAt: now, updatedAt: now, appliedAt: null, followUpAt: null, ...(jobSkills.length ? { jobSkills } : {}) });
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

  const DAY = 864e5;
  const FOLLOW_UP_DAYS = 7;

  // Status change. Moving to "Applied" stamps the date (once) and suggests a follow-up a week later;
  // going back to "Saved" clears both.
  function setStatus(applications, id, status, now = Date.now()) {
    if (!STATUSES.includes(status)) return applications;
    return applications.map(a => a.id !== id ? a : {
      ...a, status, updatedAt: now,
      appliedAt: status === "Saved" ? null : (a.appliedAt || now),
      followUpAt: status === "Saved" ? null : (status === "Applied" && !a.followUpAt ? now + FOLLOW_UP_DAYS * DAY : a.followUpAt ?? null)
    });
  }

  const setFollowUp = (applications, id, at) => applications.map(a => a.id === id ? { ...a, followUpAt: at || null, updatedAt: Date.now() } : a);

  const endOfDay = t => { const d = new Date(t); d.setHours(23, 59, 59, 999); return d.getTime(); };
  // A follow-up is due when the job is still just "Applied" and the date is today or earlier.
  const followUpDue = (a, now = Date.now()) => a.status === "Applied" && !!a.followUpAt && a.followUpAt <= endOfDay(now);
  const dueCount = (applications, now = Date.now()) => applications.filter(a => followUpDue(a, now)).length;

  // Same job = same page address, or same company + job title.
  const TRACKING = /^(utm_.*|gclid|fbclid|ref|refid|source|src|trk)$/i;
  const normUrl = u => {
    try {
      const x = new URL(u);
      if (!/^https?:$/.test(x.protocol)) return "";
      const q = [...x.searchParams].filter(([k]) => !TRACKING.test(k)).sort().map(([k, v]) => k + "=" + v).join("&");
      return (x.hostname.replace(/^www\./, "") + x.pathname.replace(/\/+$/, "") + (q ? "?" + q : "")).toLowerCase();
    } catch { return ""; }
  };
  function findByJob(applications, { company, role, url }) {
    const k = jobKey(company, role), nu = normUrl(url);
    return applications.find(a => (k !== "|" && clean(company) && clean(role) && jobKey(a.company, a.role) === k) || (nu && nu.length > 12 && normUrl(a.url) === nu)) || null;
  }

  // "Mark as applied" / "Save job" from the side panel. Never duplicates a job that is already tracked.
  function applyToJob(state, job, status, now = Date.now()) {
    const applications = (state.applications || []).slice();
    const company = clean(job.company), role = clean(job.role), jobSkills = Array.isArray(job.jobSkills) ? job.jobSkills : [];   // skills named in the job text, for the Skill gaps tab
    if (!company && !role && !normUrl(job.url)) return { applications, error: "Add the company and job title first." };
    const found = findByJob(applications, job);
    if (found) {
      const i = applications.indexOf(found);
      // Only ever move a job forward from Saved; an Interview or Offer is never reset by this button.
      if (status === "Applied" && found.status === "Saved") applications[i] = setStatus(applications, found.id, "Applied", now)[i];
      if (jobSkills.length) applications[i] = { ...applications[i], jobSkills };
      return { applications, app: applications[i], existed: true };
    }
    let app = { id: newId(), company, role, url: job.url && normUrl(job.url) ? job.url : "", status: "Saved", score: null, resumeId: null, notes: "", createdAt: now, updatedAt: now, appliedAt: null, followUpAt: null, ...(jobSkills.length ? { jobSkills } : {}) };
    applications.unshift(app);
    if (status === "Applied") { applications[0] = setStatus(applications, app.id, "Applied", now)[0]; app = applications[0]; }
    return { applications, app, existed: false };
  }

  // Cover letters are kept per job, so a letter written for one company is never shown or pasted for another.
  const MAX_COVERS = 20;
  function putCover(list, { company, role, url, text, now = Date.now() }) {
    const rest = (list || []).filter(c => c !== findByJob(list || [], { company, role, url }));
    return [{ company: clean(company), role: clean(role), url: url || "", text: String(text || ""), at: now }, ...rest].slice(0, MAX_COVERS);
  }
  const findCover = (list, job) => findByJob(list || [], job);
  // Messages to recruiters are kept the same way: one per job and kind ("recruiter-note", "referral-email", ...).
  const putMessage = (list, m) => [...putCover((list || []).filter(x => x.kind === m.kind), m).map(x => ({ ...x, kind: x.kind || m.kind })), ...(list || []).filter(x => x.kind !== m.kind)];
  const findMessage = (list, kind, job) => findByJob((list || []).filter(x => x.kind === kind), job);

  // Numbers for the Stats tab. Weeks start on Monday.
  const weekStart = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.getTime(); };
  function stats(applications, now = Date.now(), weeks = 8) {
    const applied = applications.filter(a => a.appliedAt);
    const thisWeek = weekStart(now);
    const series = Array.from({ length: weeks }, (_, i) => {
      const start = new Date(thisWeek); start.setDate(start.getDate() - 7 * (weeks - 1 - i));
      const end = new Date(start); end.setDate(end.getDate() + 7);
      return { start: start.getTime(), count: applied.filter(a => a.appliedAt >= start.getTime() && a.appliedAt < end.getTime()).length };
    });
    const interviews = applied.filter(a => a.status === "Interview" || a.status === "Offer").length;
    return {
      total: applications.length, applied: applied.length,
      appliedThisWeek: applied.filter(a => a.appliedAt >= thisWeek).length,
      interviews, offers: applied.filter(a => a.status === "Offer").length,
      rejected: applied.filter(a => a.status === "Rejected").length,
      responseRate: applied.length ? Math.round(100 * interviews / applied.length) : null,
      followUpsDue: dueCount(applications, now), series
    };
  }

  // CSV for Excel / Google Sheets. Cells that start with = + - @ could run as formulas, so they get a leading '.
  const csvCell = v => { let t = String(v ?? "").replace(/\r?\n/g, " "); if (/^[=+\-@\t]/.test(t)) t = "'" + t; return /[",]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
  const isoDay = t => t ? new Date(t).toISOString().slice(0, 10) : "";
  function toCsv(applications) {
    const head = ["Company", "Job title", "Status", "Applied on", "Follow up on", "Match %", "Job link", "Notes", "Added on"];
    const rows = applications.map(a => [a.company, a.role, a.status, isoDay(a.appliedAt), isoDay(a.followUpAt), a.score ?? "", a.url, a.notes, isoDay(a.createdAt)]);
    return "\ufeff" + [head, ...rows].map(r => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
  }

  // Base resumes: named copies of a resume to tailor from (for example Backend and Full-stack).
  const STRIP = ["atsBefore", "atsAfter", "atsMatched", "atsTotal", "atsSkipped", "addedKeywords", "aiNote", "coverage", "placements"];
  function makeBase(name, data, now = Date.now()) {
    const copy = JSON.parse(JSON.stringify(data || {}));
    STRIP.forEach(k => delete copy[k]);
    return { id: newId(), name: clean(name).slice(0, 40) || "Base resume", createdAt: now, data: copy };
  }
  const removeBase = (bases, id) => bases.filter(b => b.id !== id);

  // Deleting an application never deletes its resume version; history is managed on its own.
  const removeApplication = (applications, id) => applications.filter(a => a.id !== id);
  const removeHistory = (history, id) => history.filter(h => h.id !== id);

  const api = { STATUSES, MAX_HISTORY, HARD_LIMIT, FOLLOW_UP_DAYS, jobKey, recordTailored, setStatus, setFollowUp, followUpDue, dueCount, findByJob, putCover, findCover, putMessage, findMessage, applyToJob, weekStart, stats, toCsv, makeBase, removeBase, removeApplication, removeHistory };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.AegisTracker = api;
})(typeof self !== "undefined" ? self : this);
