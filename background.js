// background.js - AI-backed actions (tailor, cover letter, answers) and opening pages

importScripts("profile-defaults.js", "autofill-data.js", "ai-service.js", "doc-storage.js", "tracker-store.js", "answer-bank.js", "skill-uses.js", "bullet-draft.js", "skill-gap.js");

// Toolbar icon: how many questions are waiting for an answer.
async function drawBadge() {
  const { pendingQuestions, answerBank } = await chrome.storage.local.get(["pendingQuestions", "answerBank"]);
  const n = AegisAnswers.openPending(pendingQuestions, answerBank).length;
  await chrome.action.setBadgeBackgroundColor({ color: "#b45309" });
  await chrome.action.setBadgeText({ text: n ? String(Math.min(n, 99)) : "" });
}
if (chrome.action?.setBadgeText) {
  chrome.storage.onChanged.addListener((c, area) => { if (area === "local" && (c.pendingQuestions || c.answerBank)) drawBadge(); });
  drawBadge();
}

function enableSidePanelOnClick() {
  if (chrome.sidePanel?.setPanelBehavior) {
    chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
  }
}
enableSidePanelOnClick();

chrome.runtime.onInstalled.addListener(async details => {
  enableSidePanelOnClick();
  if (details.reason === "update") {
    chrome.storage.local.get(["autofillProfile", "coverLetterMeta", "coverLetters"]).then(({ autofillProfile, coverLetterMeta, coverLetters }) => {
      if (!autofillProfile) return;
      let changed = false;
      if (autofillProfile.signup) { delete autofillProfile.signup; changed = true; }   // older versions could store a portal password: delete it
      // An older version kept one generated letter for every page. Keep it with the job it was written for.
      if (coverLetterMeta && autofillProfile.coverLetterText && !(coverLetters || []).length) {
        chrome.storage.local.set({ coverLetters: [{ company: coverLetterMeta.company || "", role: coverLetterMeta.role || "", url: "", text: autofillProfile.coverLetterText, at: coverLetterMeta.at || Date.now() }] });
        autofillProfile.coverLetterText = ""; changed = true;
        chrome.storage.local.remove("coverLetterMeta");
      }
      if (changed) chrome.storage.local.set({ autofillProfile });
    });
  }
  if (details.reason === "install") {
    chrome.tabs.create({ url: chrome.runtime.getURL("editor.html?setup=1") });
  }
});

// baseId picks one of the user's saved base resumes; empty (or a deleted one) means the main profile.
async function load(baseId = "") {
  const s = await chrome.storage.local.get(["autofillProfile", "aiConfig", "baseResumes"]);
  const profile = AegisAutofillData.normalize(s.autofillProfile);
  const aiConfig = { ...DEFAULT_AI_CONFIG, ...(s.aiConfig || {}) };
  const base = baseId ? (s.baseResumes || []).find(b => b.id === baseId) : null;
  const resume = base ? JSON.parse(JSON.stringify(base.data)) : AegisAutofillData.toResumeProfile(profile);
  return { profile, resume, ai: new AIService(aiConfig), aiConfig, baseId: base ? base.id : "" };
}

// Questions about this company or role get a separate answer per job; factual ones are reused everywhere.
const JOB_SPECIFIC_RE = /why|company|role|position|\bour\b|\bus\b|\bwe\b|\bthis\b|know about|interest|excite|motivat|team|product|mission|opportunit|cover/i;

function answerKey(question, jobContext, facts) {
  const q = String(question || "").toLowerCase().replace(/\s+/g, " ").trim();
  const text = [q, JOB_SPECIFIC_RE.test(q) ? String(jobContext || "") : "", JSON.stringify(facts)].join("|");
  return "a:" + [...text].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7);
}

const handlers = {
  async OPEN_EDITOR(m) {
    const q = new URLSearchParams();
    if (m.section) q.set("section", m.section);
    if (m.setup) q.set("setup", "1");
    await chrome.tabs.create({ url: chrome.runtime.getURL("editor.html" + (q.toString() ? "?" + q : "")) });
    return { success: true };
  },

  async SCAN_JOB(m) {
    const { resume, ai } = await load(m.baseId);
    const text = String(m.jobText || "");
    const key = "scan:" + [...(text + "|" + ai._profileText(resume) + "|" + ai.hasKey)].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7);
    const store = await chrome.storage.local.get("scanCache");
    const cache = store.scanCache || {};
    if (cache[key]) return { success: true, ...cache[key].res };
    const res = await ai.scanJobFit(text, resume, { useAi: !!m.useAi });
    if (res.source === "ai") {   // only cache real AI results
      cache[key] = { res, at: Date.now() };
      const keep = Object.entries(cache).sort((a, b) => b[1].at - a[1].at).slice(0, 15);
      await chrome.storage.local.set({ scanCache: Object.fromEntries(keep) });
    }
    return { success: true, ...res };
  },

  async TAILOR_RESUME(m) {
    const { resume, ai, baseId } = await load(m.baseId);
    if (!resume.experience.length && !resume.projects.length && !resume.education.length) {
      return { success: false, error: "Your resume details are empty. Opening setup so you can re-read your resume." };
    }
    const data = await ai.tailorResume(m.jobText, resume, m.targetRole, m.targetCompany, m.addKeywords || [], {
      status: m.gapStatus || {}, terms: (m.requirements || []).map(r => r.term),
      uses: (await chrome.storage.local.get("skillUses")).skillUses || {}   // where the user said they used each skill
    });
    // Real re-check: does each scanned requirement now appear in the tailored resume text?
    let after = data.atsAfter, before = data.atsBefore, hit = 0, total = 0, skipped = [];
    if (Array.isArray(m.requirements) && m.requirements.length) {
      const text = ai._profileText(data);
      const isHit = r => r.status === "matched" || ai.hasTerm(text, r.term);
      hit = m.requirements.filter(isHit).length; total = m.requirements.length;
      skipped = m.requirements.filter(r => !isHit(r)).map(r => r.term);
      after = scoreOf(m.requirements, isHit);
      before = scoreOf(m.requirements, r => r.status === "matched");
    }
    data.atsBefore = before; data.atsAfter = after; data.atsMatched = hit; data.atsTotal = total; data.atsSkipped = skipped;   // the viewer header shows these
    // Track the job and keep this version so it can be reopened later (stored only in this browser).
    const st = await chrome.storage.local.get(["applications", "resumeHistory"]);
    const rec = AegisTracker.recordTailored(st, { company: m.targetCompany, role: m.targetRole, url: m.url, score: after, data, baseId, jd: ai._condenseJd(m.jobText, 2500), jobSkills: ai.termsIn(m.jobText) });
    await chrome.storage.local.set({
      latestTailoredResume: {
        data, targetRole: m.targetRole, targetCompany: m.targetCompany,
        matchScore: after, usedAI: ai.hasKey, timestamp: Date.now(), historyId: rec.historyId, baseId, jd: ai._condenseJd(m.jobText, 2500)
      },
      applications: rec.applications, resumeHistory: rec.resumeHistory
    });
    return { success: true, before, after, hit, total, skipped, added: data.addedKeywords, placed: data.placements || [], coverage: data.coverage || [], usedAI: ai.hasKey && !data.aiNote, aiNote: data.aiNote || "" };
  },

  async COVER_LETTER(m) {
    const { resume, ai, profile } = await load(m.baseId);
    if (!ai.hasKey) return { success: false, error: "Add a Gemini or Groq API key in Settings to generate a cover letter." };
    try {
      const text = await ai.generateCoverLetter(m.jobText, resume, m.role, m.company);
      const st = await chrome.storage.local.get("coverLetters");
      await chrome.storage.local.set({ coverLetters: AegisTracker.putCover(st.coverLetters || [], { company: m.company, role: m.role, url: m.url, text }) });
      return { success: true, text };
    } catch (e) {
      return { success: false, error: e.message };
    }
  },

  // One AI call: a short message to a recruiter or a possible referrer. The user edits, copies and sends it.
  async OUTREACH(m) {
    const { resume, ai } = await load(m.baseId);
    if (!ai.hasKey) return { success: false, error: "Add a Gemini, Groq or OpenRouter key in Settings to write a message." };
    try {
      const to = m.to === "referral" ? "referral" : "recruiter", format = m.format === "email" ? "email" : "note";
      const r = await ai.generateOutreach(m.jobText, resume, { role: m.role, company: m.company, to, format });
      const st = await chrome.storage.local.get("outreach");
      await chrome.storage.local.set({ outreach: AegisTracker.putMessage(st.outreach || [], { kind: `${to}-${format}`, company: m.company, role: m.role, url: m.url, text: r.text }) });
      return { success: true, ...r };
    } catch (e) {
      return { success: false, error: e.message };
    }
  },

  // One AI call: a bullet from the user's own words. Nothing is saved here.
  async DRAFT_BULLET(m) {
    const { resume, ai } = await load(m.baseId);
    if (!ai.hasKey) return { success: false, error: "Add a free AI key in Settings, or use your own words." };
    try {
      return { success: true, ...await ai.draftBullet({ term: m.term, words: m.words, place: m.place, siblings: AegisBulletDraft.bulletsAt(resume, m.place) }) };
    } catch (e) {
      return { success: false, error: e.message };
    }
  },

  // Adds a bullet the user approved to the resume they tailor from, or takes it out again (undo).
  async SAVE_BULLET(m) {
    const { profile, baseId } = await load(m.baseId);
    const s = await chrome.storage.local.get(["baseResumes", "masterGenericResume"]);
    const gone = { success: false, error: "This job or project is no longer on your resume." };
    const text = String(m.text || "").slice(0, 400);
    if (baseId) {
      const at = s.baseResumes.findIndex(b => b.id === baseId), data = AegisBulletDraft.inResume(s.baseResumes[at].data, m.place, text, !!m.remove);
      if (!data) return gone;
      s.baseResumes[at] = { ...s.baseResumes[at], data };
      await chrome.storage.local.set({ baseResumes: s.baseResumes });
      return { success: true, resume: s.baseResumes[at].name };
    }
    const next = AegisBulletDraft.inProfile(profile, m.place, text, !!m.remove);
    if (!next) return gone;
    // The resume page keeps its own copy, which may hold edits made there: add the line to that copy, do not rebuild it.
    const master = (s.masterGenericResume && AegisBulletDraft.inResume(s.masterGenericResume, m.place, text, !!m.remove)) || AegisAutofillData.toResumeProfile(next);
    await chrome.storage.local.set({ autofillProfile: next, masterGenericResume: master, candidateProfile: master });
    return { success: true, resume: "your main resume" };
  },

  // Skill gaps across every tracked job. Local counting only, no AI call.
  async SKILL_GAPS() {
    const { resume, ai } = await load();
    const s = await chrome.storage.local.get(["applications", "resumeHistory", "skillUses", "baseResumes"]);
    const have = [resume, ...(s.baseResumes || []).map(b => b.data)].map(r => ai._profileText(r || {})).join("\n");
    return { success: true, ...AegisSkillGap.report({ apps: s.applications || [], history: s.resumeHistory || [], termsIn: t => ai.termsIn(t), has: t => ai.hasTerm(have, t), state: t => AegisSkills.state(s.skillUses, t) }) };
  },

  async ANSWER_QUESTION(m) {
    const { resume, ai, profile } = await load();
    if (!ai.hasKey) return { success: true, answer: "" };
    const extra = {
      noticePeriod: profile.preferences.noticePeriod,
      expectedSalary: profile.preferences.salary,
      currentSalary: profile.preferences.currentCtc,
      location: [profile.personal.city, profile.personal.country].filter(Boolean).join(", "),
      inputType: m.inputType || "textarea",
      maxLength: m.maxLength || 0
    };
    const key = answerKey(m.question, m.jobContext, [ai._profileText(resume), extra]);
    const cache = (await chrome.storage.local.get("answerCache")).answerCache || {};
    if (cache[key]) return { success: true, answer: cache[key].answer };
    const answer = await ai.answerScreeningQuestion(m.question, m.jobContext, resume, extra);
    if (answer) {
      const latest = (await chrome.storage.local.get("answerCache")).answerCache || {};
      latest[key] = { answer, at: Date.now() };
      await chrome.storage.local.set({ answerCache: Object.fromEntries(Object.entries(latest).sort((a, b) => b[1].at - a[1].at).slice(0, 100)) });
    }
    return { success: true, answer };
  },

  async GET_GEMINI_MODELS(m) {
    const { ai, aiConfig } = await load();
    const key = m.apiKey || (aiConfig.geminiKeys || []).find(Boolean) || "";
    if (!key) return { success: false, error: "Enter a Gemini API key first." };
    try {
      const models = await ai.listGeminiModels(key, !!m.refresh);
      return { success: true, models };
    } catch (e) {
      return { success: false, error: e.message };
    }
  },

  async GET_DOCUMENT_DATA(m) {
    const kind = m.kind === "coverLetter" ? "coverLetter" : "resume";
    const s = await chrome.storage.local.get("autofillProfile");
    const profile = AegisAutofillData.normalize(s.autofillProfile);
    const meta = profile.documents?.[kind];
    if (!meta) return { success: true, doc: null };
    const doc = await AegisDocStore.get(kind, meta);
    return { success: true, doc };
  },

  async PARSE_RESUME(m) {
    const { ai } = await load();
    if (!ai.hasKey) return { success: false, error: "NO_KEY" };
    try {
      return { success: true, parsed: await ai.parseResumeText(m.text) };
    } catch (e) {
      return { success: false, error: e.message };
    }
  },

  // Which keys are ready or resting (local data only, never calls an AI provider).
  async AI_STATUS() {
    const { ai } = await load();
    return { success: true, keys: await ai.keyStatus() };
  },

  // Usage numbers for the panel's meter. Local data only, unless the user asks to refresh OpenRouter's counter.
  async AI_USAGE(m) {
    const { ai } = await load();
    let note = "";
    if (m.refreshOpenRouter) { try { await ai.refreshOpenRouterUsage(); } catch (e) { note = e.message; } }
    await AIService._lq;
    const l = (await chrome.storage.local.get("aiUsage")).aiUsage || {};
    if (l.day !== AIService.pacificDay()) l.models = {};
    return { success: true, usage: l, keys: await ai.keyStatus(), hasOpenRouter: ai.openrouterKeys.length > 0, note };
  },

  async TEST_AI() {
    const { ai } = await load();
    if (!ai.hasKey) return { success: false, error: "No API key saved." };
    try { return { success: await ai.ping() }; } catch (e) { return { success: false, error: e.message }; }
  },

  // "Mark as applied" and "Save job" in the side panel. It only changes the tracker; it never touches the page.
  async APPLY_JOB(m) {
    const st = await chrome.storage.local.get("applications");
    const jobSkills = m.jobText ? new AIService().termsIn(m.jobText) : [];
    const r = AegisTracker.applyToJob(st, { ...(m.job || {}), jobSkills }, m.status === "Applied" ? "Applied" : "Saved");
    if (r.error) return { success: false, error: r.error };
    await chrome.storage.local.set({ applications: r.applications });
    return { success: true, existed: r.existed, app: r.app };
  },

  // Bullet check: one AI call that rewords weak bullets (never adds numbers). The free local check runs in the viewer.
  async REVIEW_BULLETS(m) {
    const { ai } = await load();
    if (!ai.hasKey) return { success: false, error: "Add a Gemini, Groq or OpenRouter key in Settings to get AI suggestions. The free check above still works." };
    try { return { success: true, items: await ai.improveBullets(m.items || [], m.resume || {}, m.jd || "") }; }
    catch (e) { return { success: false, error: e.message }; }
  },

  async OPEN_TRACKER() {
    await chrome.tabs.create({ url: chrome.runtime.getURL("tracker.html") });
    return { success: true };
  },

  // Reopen a saved version: it becomes the current tailored resume, then the viewer opens on it.
  async OPEN_HISTORY(m) {
    const { resumeHistory = [] } = await chrome.storage.local.get("resumeHistory");
    const h = resumeHistory.find(x => x.id === m.id);
    if (!h) return { success: false, error: "That version was deleted." };
    await chrome.storage.local.set({ latestTailoredResume: { data: h.data, targetRole: h.role, targetCompany: h.company, matchScore: h.score, timestamp: h.at, historyId: h.id, baseId: h.baseId || "", jd: h.jd || "" } });
    return handlers.OPEN_RESUME_VIEWER({ mode: "tailored", company: h.company, role: h.role });
  },

  async OPEN_RESUME_VIEWER(m) {
    const q = new URLSearchParams();
    ["mode", "company", "role"].forEach(k => m[k] && q.set(k, m[k]));
    await chrome.tabs.create({ url: chrome.runtime.getURL("resume-viewer.html" + (q.toString() ? "?" + q : "")) });
    return { success: true };
  }
};

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const fn = handlers[message?.action];
  if (!fn) return false;
  fn(message).then(sendResponse).catch(e => sendResponse({ success: false, error: e.message }));
  return true;
});
