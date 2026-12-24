// backup.js - builds and checks the backup file (Settings > Backup).
// Pure functions (no chrome.* calls) so they run in the editor page and in Node tests.
// Only the keys listed here are ever written to or read from a file. API keys live in "aiConfig", which is not listed.
(function (root) {
  const APP = "auto-job-resume-tailor";
  const FORMAT = 1;
  const isObj = v => !!v && typeof v === "object" && !Array.isArray(v);
  const KEYS = {
    autofillProfile: isObj, candidateProfile: isObj, masterGenericResume: isObj, latestTailoredResume: isObj, autofillOptions: isObj,
    applications: Array.isArray, resumeHistory: Array.isArray, baseResumes: Array.isArray, coverLetters: Array.isArray,
    skillUses: isObj, outreach: Array.isArray, answerBank: Array.isArray, pendingQuestions: Array.isArray, saveButtonHidden: Array.isArray, selectedBaseId: v => typeof v === "string"
  };
  const DOC_IDS = ["resume", "coverLetter", "masterResume"];
  const DOC_TYPE = /^data:(application\/pdf|application\/vnd\.openxmlformats-officedocument\.wordprocessingml\.document|application\/octet-stream);base64,[A-Za-z0-9+/=]+$/;

  // Copy without prototype keys and without old inline files (files travel in "docs"). Links are checked where they are shown.
  function safeCopy(v, depth = 0) {
    if (depth > 12) return null;
    if (Array.isArray(v)) return v.map(x => safeCopy(x, depth + 1));
    if (!isObj(v)) return v;
    const out = {};
    for (const [k, x] of Object.entries(v)) if (!["__proto__", "constructor", "prototype", "dataUrl"].includes(k)) out[k] = safeCopy(x, depth + 1);
    return out;
  }

  function build(store, docs = [], { version = "", now = Date.now() } = {}) {
    const data = {};
    for (const [k, ok] of Object.entries(KEYS)) if (ok(store?.[k])) data[k] = safeCopy(store[k]);
    return { app: APP, format: FORMAT, version, exportedAt: new Date(now).toISOString(), data,
      docs: docs.filter(d => d && DOC_IDS.includes(d.id) && d.dataUrl).map(({ id, name, type, size, dataUrl }) => ({ id, name, type, size, dataUrl })) };
  }

  // Text of a backup file -> checked content. Throws a message the user can act on.
  function parse(text) {
    let raw;
    try { raw = JSON.parse(text); } catch (e) { throw new Error("This file is not a backup (it is not valid JSON)."); }
    if (!isObj(raw) || raw.app !== APP || !isObj(raw.data)) throw new Error("This file is not a backup from Auto Job Resume Tailor.");
    if (!(Number(raw.format) <= FORMAT)) throw new Error("This backup was made by a newer version. Update the extension first.");
    const data = {};
    for (const [k, ok] of Object.entries(KEYS)) {
      if (!ok(raw.data[k])) continue;
      const v = safeCopy(raw.data[k]);
      data[k] = Array.isArray(v) ? v.filter(x => k === "saveButtonHidden" ? typeof x === "string" : isObj(x)) : v;
    }
    if (!Object.keys(data).length) throw new Error("This backup is empty.");
    const docs = (Array.isArray(raw.docs) ? raw.docs : []).filter(d => isObj(d) && DOC_IDS.includes(d.id) && DOC_TYPE.test(String(d.dataUrl || "")))
      .map(d => ({ id: d.id, name: String(d.name || d.id).slice(0, 200), type: String(d.type || "application/pdf"), dataUrl: d.dataUrl }));
    // The profile must not name a file that is not in the backup.
    const meta = data.autofillProfile?.documents;
    if (isObj(meta)) for (const id of DOC_IDS) if (!docs.some(d => d.id === id)) meta[id] = null;
    return { data, docs, exportedAt: raw.exportedAt || "", version: String(raw.version || "") };
  }

  // Counts for the "what is in here" line.
  function summary(store, docs = []) {
    const n = k => (Array.isArray(store?.[k]) ? store[k].length : 0);
    const p = store?.autofillProfile?.personal || {};
    const plural = (c, one, many = one + "s") => (c ? `${c} ${c === 1 ? one : many}` : "");
    return [
      [p.firstName, p.lastName].filter(Boolean).join(" ") ? `profile of ${[p.firstName, p.lastName].filter(Boolean).join(" ")}` : "",
      plural(n("applications"), "application"), plural(n("resumeHistory"), "tailored resume"), plural(n("baseResumes"), "base resume"),
      plural(n("coverLetters"), "cover letter"), plural(n("answerBank"), "saved answer"), plural(docs.length, "file")
    ].filter(Boolean);
  }

  const fileName = (now = Date.now()) => { const d = new Date(now), z = x => String(x).padStart(2, "0"); return `resume-tailor-backup-${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}.json`; };

  const api = { KEYS: Object.keys(KEYS), DOC_IDS, build, parse, summary, fileName };
  root.AegisBackup = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
