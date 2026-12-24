// panel.js - side panel: job card, one-click autofill (including iframes), tailoring, cover letter

const $ = id => document.getElementById(id);
let job = { role: "", company: "", text: "", url: "" };
let apps = [], bases = [], baseId = "", covers = [], messages = [], uses = {};
let manualJob = null;           // user-edited job overrides detection for the current tab
let currentTab = null;
let lastLoadedUrl = "";
let spaRetryTimer = null;
let navDebounceTimer = null;
let profile = AegisAutofillData.normalize(null);

function say(msg, kind = "") {
  const el = $("status");
  el.textContent = msg;
  el.className = "status " + kind;
}

async function activeTab() {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  return tab;
}

function rawSend(tabId, msg, opts = undefined) {
  return new Promise(resolve => {
    const cb = res => resolve(chrome.runtime.lastError ? null : res);
    if (opts) chrome.tabs.sendMessage(tabId, msg, opts, cb);
    else chrome.tabs.sendMessage(tabId, msg, cb);
  });
}

async function ensureContentScripts(tabId, allFrames = false, frameId = undefined) {
  const target = frameId !== undefined ? { tabId, frameIds: [frameId] } : { tabId, allFrames };
  try {
    await chrome.scripting.executeScript({ target, files: ["autofill-data.js", "autofill-engine.js", "answer-bank.js", "content.js"] });
    await chrome.scripting.insertCSS({ target, files: ["content.css"] });
    return true;
  } catch (e) {
    return false;   // chrome:// pages, web store, etc.
  }
}

// Tabs opened before the extension was installed/reloaded have no content script: inject it and retry.
async function sendToTab(tabId, msg, frameId = undefined) {
  const opts = frameId !== undefined ? { frameId } : undefined;
  let res = await rawSend(tabId, msg, opts);
  if (res) return res;
  if (!(await ensureContentScripts(tabId, frameId === undefined, frameId))) return null;
  return rawSend(tabId, msg, opts);
}

// ---------- AI key meter: which keys can be used now, and when a resting one is free ----------
let keyStatus = [];
const fmtWait = sec => sec >= 3600 ? `${Math.ceil(sec / 3600)}h` : sec >= 90 ? `${Math.ceil(sec / 60)}m` : `${Math.max(1, sec)}s`;
function drawMeter() {
  const box = $("ai-meter");
  box.hidden = !keyStatus.length;
  if (!keyStatus.length) return;
  const now = Date.now();
  box.replaceChildren(...keyStatus.map(k => {
    const left = k.until ? Math.ceil((k.until - now) / 1000) : 0;
    const state = k.until && left <= 0 ? "ready" : k.state;
    const el = document.createElement("span");
    el.className = state;
    el.textContent = state === "ready" ? `${k.label} ready`
      : state === "invalid" ? `${k.label}: key rejected`
      : state === "daily" ? `${k.label}: daily limit, ~${fmtWait(left)}`
      : `${k.label}: free in ${fmtWait(left)}`;
    if (state === "invalid") { el.style.cursor = "pointer"; el.title = "Fix the key in Settings"; el.onclick = () => openEditor("settings"); }
    return el;
  }));
}
async function refreshMeter() {
  const res = await chrome.runtime.sendMessage({ action: "AI_USAGE" }).catch(() => null);
  keyStatus = res?.success ? res.keys : [];
  usage = res?.success ? res.usage : null; hasOpenRouter = !!res?.hasOpenRouter;
  drawMeter(); drawSwitch(); drawUsage();
}

// ---------- Usage and limits: tokens used today, limits the providers reported, and fallbacks ----------
let usage = null, hasOpenRouter = false, orNote = "";
const fmtN = n => n >= 1e6 ? (n / 1e6).toFixed(1) + "M" : n >= 1e4 ? Math.round(n / 1e3) + "k" : n >= 1e3 ? (n / 1e3).toFixed(1) + "k" : String(Math.round(n));
const ago = t => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? "just now" : m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`; };
const modelName = k => k.split("|")[1].replace(/^models\//, "").replace(/^(openai|meta-llama|google|qwen)\//, "").replace(/:free$/, "");
const provName = k => ({ gemini: "Gemini", groq: "Groq", openrouter: "OpenRouter" })[k.split("|")[0]] || k;
const tag = (tagName, cls, text) => { const e = document.createElement(tagName); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
function bar(frac) { const b = tag("div", "u-bar" + (frac > 0.9 ? " hot" : frac > 0.7 ? " warn" : "")), i = tag("i"); i.style.width = Math.max(2, Math.min(100, Math.round(frac * 100))) + "%"; b.append(i); return b; }
function urow(title, right, frac) { const r = tag("div", "u-row"), t = tag("div", "u-top"); t.append(tag("span", "", title), tag("span", "", right)); r.append(t); if (frac != null) r.append(bar(frac)); return r; }

// The latest fallback, shown right under the key chips so it is visible without opening anything.
function drawSwitch() {
  const el = $("ai-switch"), ev = usage?.events?.[0];
  const fresh = ev && Date.now() - ev.at < 30 * 60000;
  el.hidden = !fresh;
  if (fresh) el.textContent = `${ev.from} hit its ${ev.why}. ${ev.to} answered instead (${ago(ev.at)}).`;
}

function drawUsage() {
  const box = $("usage-box");
  box.hidden = !keyStatus.length;
  if (box.hidden || $("usage-body").hidden) return;
  const body = $("usage-body"), u = usage || {}, kids = [];
  const models = Object.entries(u.models || {}).sort((a, b) => b[1].tok - a[1].tok);
  const totalTok = models.reduce((n, [, m]) => n + m.tok, 0), totalReq = models.reduce((n, [, m]) => n + m.req, 0);
  kids.push(tag("div", "u-note", `Today: ${totalReq} AI call${totalReq === 1 ? "" : "s"}, ${fmtN(totalTok)} tokens used by this extension.`));

  const gem = models.filter(([k]) => k.startsWith("gemini|"));
  if (gem.length) {
    const sec = tag("div", "u-sec"); sec.append(tag("h4", "", "Gemini (free)"));
    for (const [k, m] of gem) {
      const lim = u.limits?.[k]?.rpd;
      const hit = lim && m.fail > 0 && m.req === 0;   // Google refused it today and it never answered
      sec.append(urow(modelName(k), hit ? `limit reached (${lim}/day)` : lim ? `${m.req} / ${lim} requests` : `${m.req} requests · ${fmtN(m.tok)} tokens`, hit ? 1 : lim ? m.req / lim : null));
    }
    sec.append(tag("div", "u-note", "Google does not report remaining free quota. Counts are what this extension used; the limit appears after Google reports it. Daily quota resets at midnight Pacific time."));
    kids.push(sec);
  }
  const grq = Object.values(u.groq || {}).filter(g => g.limitTok != null || g.limitReq != null);
  if (grq.length) {
    const sec = tag("div", "u-sec"); sec.append(tag("h4", "", "Groq (real numbers from Groq)"));
    for (const g of grq) {
      const name = `${g.key} \u00b7 ${g.model.replace(/^openai\//, "")}`;
      if (g.limitTok != null && g.remainTok != null) {
        const wait = g.resetTok && g.resetTok > Date.now() ? ` · full in ${fmtWait(Math.ceil((g.resetTok - Date.now()) / 1000))}` : "";
        sec.append(urow(`${name}: tokens this minute`, `${fmtN(g.remainTok)} left of ${fmtN(g.limitTok)}${wait}`, 1 - g.remainTok / g.limitTok));
      }
      if (g.limitReq != null && g.remainReq != null) sec.append(urow(`${name}: requests today`, `${fmtN(g.remainReq)} left of ${fmtN(g.limitReq)}`, 1 - g.remainReq / g.limitReq));
    }
    kids.push(sec);
  } else {
    const grqUsed = models.filter(([k]) => k.startsWith("groq|"));
    if (grqUsed.length) { const sec = tag("div", "u-sec"); sec.append(tag("h4", "", "Groq")); grqUsed.forEach(([k, m]) => sec.append(urow(modelName(k), `${m.req} requests · ${fmtN(m.tok)} tokens`))); kids.push(sec); }
  }
  const orUsed = models.filter(([k]) => k.startsWith("openrouter|"));
  if (hasOpenRouter || orUsed.length) {
    const sec = tag("div", "u-sec"); sec.append(tag("h4", "", "OpenRouter (free models)"));
    const o = u.openrouter;
    if (o && o.limit != null && o.used != null) sec.append(urow("Free-model requests today", `${o.used} / ${o.limit}`, o.used / o.limit));
    orUsed.forEach(([k, m]) => sec.append(urow(modelName(k), `${m.req} requests · ${fmtN(m.tok)} tokens`)));
    if (hasOpenRouter) {
      const b = tag("button", "linkish u-btn", o ? `Refresh OpenRouter count (checked ${ago(o.at)})` : "Check OpenRouter count (1 small request)");
      b.onclick = async () => { b.disabled = true; b.textContent = "Checking\u2026"; const r = await chrome.runtime.sendMessage({ action: "AI_USAGE", refreshOpenRouter: true }).catch(() => null); orNote = r?.note || ""; await refreshMeter(); };
      sec.append(b); if (orNote) sec.append(tag("div", "u-note", orNote.slice(0, 120)));
    }
    kids.push(sec);
  }
  const ev = (u.events || []).slice(0, 5);
  if (ev.length) {
    const sec = tag("div", "u-sec"); sec.append(tag("h4", "", "Recent switches"));
    ev.forEach(e => sec.append(tag("div", "u-ev", `${ago(e.at)}: ${e.from} hit its ${e.why}, ${e.to} answered.`)));
    kids.push(sec);
  }
  if (!models.length && !grq.length) kids.push(tag("div", "u-note", "No AI calls yet today. Numbers appear after the first one."));
  body.replaceChildren(...kids);
}
$("btn-usage").onclick = () => {
  const open = $("usage-body").hidden;
  $("usage-body").hidden = !open; $("btn-usage").setAttribute("aria-expanded", String(open));
  $("btn-usage").textContent = open ? "Hide usage and limits" : "Usage and limits";
  drawUsage();
};
setInterval(() => { if (keyStatus.some(k => k.until)) drawMeter(); }, 1000);   // countdown only; no calls
setInterval(refreshMeter, 8000);

// ---------- Tracker bits: due follow-ups, duplicate warning, Mark as applied, Save job, base resume ----------
const shortDate = t => new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short" });

function setTracker(list) {
  apps = list;
  const due = AegisTracker.dueCount(list);
  const el = $("tracker-count");
  el.classList.toggle("due", due > 0);
  el.textContent = due ? `${due} follow-up${due > 1 ? "s" : ""} due` : list.length ? `${list.length} saved` : "";
  refreshJobStatus();
}

// Tells the user if this job is already in the tracker, and keeps the two buttons honest.
function refreshJobStatus() {
  const note = $("dup-note"), applied = $("btn-applied"), save = $("btn-save-job");
  const found = AegisTracker.findByJob(apps, { company: job.company, role: job.role, url: job.url });
  note.hidden = !found; note.classList.remove("done");
  applied.disabled = false; save.disabled = false;
  applied.textContent = "Mark as applied"; save.textContent = "Save job";
  if (!found) return;
  if (found.status === "Saved") {
    note.textContent = `Already in your tracker (saved ${shortDate(found.createdAt)}). You have not applied yet.`;
    save.disabled = true; save.textContent = "Saved";
  } else {
    note.textContent = found.status === "Applied"
      ? `You already applied to this job on ${shortDate(found.appliedAt || found.updatedAt)}.`
      : `This job is in your tracker: ${found.status}.`;
    applied.disabled = true; applied.textContent = found.status === "Applied" ? `Applied ${shortDate(found.appliedAt || found.updatedAt)}` : found.status;
    save.disabled = true; save.textContent = "In tracker";
  }
}

async function applyToThisJob(status) {
  readJobInputs();
  const res = await chrome.runtime.sendMessage({ action: "APPLY_JOB", status, job: { company: job.company, role: job.role, url: job.url }, jobText: job.text });
  if (!res?.success) { say(res?.error || "Could not update the tracker.", "err"); return; }
  say(status === "Applied" ? "Marked as applied. A follow-up is set for next week." : res.existed ? "Already in your tracker." : "Saved to your tracker.", "ok");
}
$("btn-applied").onclick = () => applyToThisJob("Applied");
$("btn-save-job").onclick = () => applyToThisJob("Saved");

function renderBases() {
  $("base-wrap").hidden = !bases.length;
  const sel = $("base-select");
  sel.replaceChildren(new Option("Main profile", ""), ...bases.map(b => new Option(b.name, b.id)));
  sel.value = baseId;
}
$("base-select").onchange = async () => {
  baseId = $("base-select").value;
  await chrome.storage.local.set({ selectedBaseId: baseId });
  renderMatch();
};

// ---------- Profile / rows ----------
async function loadProfile() {
  const s = await chrome.storage.local.get(["autofillProfile", "coverLetterMeta", "aiConfig", "applications", "baseResumes", "selectedBaseId", "coverLetters", "outreach", "skillUses"]);
  messages = s.outreach || []; uses = s.skillUses || {};
  covers = s.coverLetters || [];
  setTracker(s.applications || []);
  bases = s.baseResumes || [];
  baseId = bases.some(b => b.id === s.selectedBaseId) ? s.selectedBaseId : "";
  renderBases();
  const cfg = s.aiConfig || {};
  $("key-hint").hidden = !!((cfg.geminiKeys || []).some(Boolean) || (cfg.groqKeys || []).some(Boolean) || (cfg.openrouterKeys || []).some(Boolean) || cfg.groqKey);
  profile = AegisAutofillData.normalize(s.autofillProfile);
  $("setup-banner").hidden = !AegisAutofillData.isEmpty(profile);
  $("resume-name").textContent = profile.documents.resume?.name || (AegisAutofillData.isEmpty(profile) ? "No resume uploaded" : "Using your saved profile");
  renderCover();
}

// The cover letter belongs to one job. A letter written for another company is never shown or pasted here.
const coverForJob = () => AegisTracker.findCover(covers, { company: job.company, role: job.role, url: job.url });
function renderCover() {
  const c = coverForJob();
  $("cover-name").textContent = c ? `Written for ${c.company || "this job"}` : "Not generated for this job";
  $("cover-text").hidden = !c; $("cover-actions").hidden = !c;
  if (c && $("cover-text").value !== c.text) $("cover-text").value = c.text;
  if (!c) $("cover-text").value = "";
  $("btn-cover").textContent = c ? "Regenerate Cover Letter" : "Generate Cover Letter";
  renderMessage();
}

// ---------- Message to a recruiter or referrer: written on click, kept per job and kind, never sent from here ----------
const msgKind = () => `${$("msg-to").value}-${$("msg-format").value}`;
const messageNow = () => AegisTracker.findMessage(messages, msgKind(), { company: job.company, role: job.role, url: job.url });
let msgChecks = {};            // kind -> things in the last message the user should verify
function countMessage() {
  const n = $("msg-text").value.length, note = $("msg-format").value === "note";
  $("msg-count").textContent = note ? `${n} of 200 characters` : `${n} characters`;
  $("msg-count").classList.toggle("over", note && n > 200);
}
function renderMessage() {
  const m = messageNow();
  for (const id of ["msg-text", "msg-foot"]) $(id).hidden = !m;
  if (m && document.activeElement !== $("msg-text")) $("msg-text").value = m.text;
  if (!m) $("msg-text").value = "";
  const check = (m && msgChecks[msgKind() + m.text]) || [];
  $("msg-check").hidden = !check.length;
  $("msg-check").textContent = check.length ? `Check before sending, this is not in your resume or the job: ${check.join(", ")}` : "";
  $("btn-msg").textContent = m ? "Write it again (1 AI call)" : "Write message (1 AI call)";
  countMessage();
}
$("msg-to").onchange = $("msg-format").onchange = renderMessage;
$("msg-text").addEventListener("input", countMessage);
$("msg-text").addEventListener("change", async () => {
  const list = (await chrome.storage.local.get("outreach")).outreach || [], m = AegisTracker.findMessage(list, msgKind(), { company: job.company, role: job.role, url: job.url });
  if (m) { m.text = $("msg-text").value; await chrome.storage.local.set({ outreach: list }); }
});
$("btn-copy-msg").onclick = async () => { await navigator.clipboard.writeText($("msg-text").value); say("Copied. Paste it where you want to send it.", "ok"); };
$("btn-msg").onclick = async () => {
  if (AegisAutofillData.isEmpty(profile)) { say("Import your resume first.", "err"); return; }
  readJobInputs();
  if (!job.company && !job.role) { say("Add the company and job title first.", "err"); return; }
  const btn = $("btn-msg"), kind = msgKind();
  btn.disabled = true; btn.textContent = "Writing…";
  const res = await chrome.runtime.sendMessage({ action: "OUTREACH", to: $("msg-to").value, format: $("msg-format").value, jobText: job.text, role: job.role, company: job.company, url: job.url, baseId }).catch(e => ({ success: false, error: e.message }));
  btn.disabled = false;
  if (res?.success) { msgChecks[kind + res.text] = res.check; messages = (await chrome.storage.local.get("outreach")).outreach || []; }
  renderMessage();
  say(res?.success ? "Message ready. Read it before you send it." : res?.error || "Could not write the message.", res?.success ? "ok" : "err");
};

// ---------- Job ----------
let excluded = new Set();      // gap keywords the user tapped off

async function loadJob(force = false) {
  clearTimeout(navDebounceTimer);
  clearTimeout(spaRetryTimer);
  currentTab = await activeTab();
  const nextUrl = currentTab?.url || "";
  if (nextUrl !== lastLoadedUrl) {
    $("completion").hidden = true;
    closeAnswers();
    say("");
    lastLoadedUrl = nextUrl;
  }
  if (manualJob && manualJob.tabUrl === currentTab?.url) { job = manualJob; return renderJob(); }
  manualJob = null;
  const prevSig = `${job.role}|${job.company}|${job.text.slice(0, 80)}`;
  job = { role: "", company: "", text: "", url: nextUrl };
  if (currentTab?.id) {
    const res = await sendToTab(currentTab.id, { action: "GET_JOB_DETAILS", force }, 0);
    if (res?.success) job = { ...res.data, url: res.data.url || nextUrl };
  }
  excluded = new Set();
  renderJob();

  // SPAs (LinkedIn/Workday) often finish updating the JD pane shortly after route change
  const newSig = `${job.role}|${job.company}|${job.text.slice(0, 80)}`;
  if (force && currentTab?.id && (job.text.length < 150 || newSig === prevSig)) {
    spaRetryTimer = setTimeout(async () => {
      if (manualJob || !currentTab?.id) return;
      const retry = await sendToTab(currentTab.id, { action: "GET_JOB_DETAILS", force: true }, 0);
      if (retry?.success && retry.data.text && retry.data.text !== job.text) {
        job = { ...retry.data, url: retry.data.url || currentTab.url };
        renderJob();
      }
    }, 1200);
  }
}

function renderJob() {
  $("in-role").value = job.role || "";
  $("in-company").value = job.company || "";
  // "Detecting…" is only true while the page is being read.
  $("in-role").placeholder = "Job title";
  $("in-company").placeholder = "Company name";
  $("in-jd").value = job.text || "";
  $("job-avatar").textContent = (job.company || "?").trim().charAt(0).toUpperCase();
  let host = "";
  try { host = new URL(job.url).hostname.replace(/^www\./, ""); } catch (e) {}
  $("job-host").textContent = host || "No page";
  $("jd-box").open = job.text.length < 60;   // nothing detected: show the box so it can be pasted
  refreshJobStatus();
  renderCover();
  renderMatch();
}

function readJobInputs() {
  job = { role: $("in-role").value.trim(), company: $("in-company").value.trim(), text: $("in-jd").value.trim(), url: currentTab?.url || "" };
  manualJob = { ...job, tabUrl: currentTab?.url };
}

let matchTimer;
for (const id of ["in-role", "in-company", "in-jd"]) {
  $(id).addEventListener("input", () => { readJobInputs(); refreshJobStatus(); renderCover(); clearTimeout(matchTimer); matchTimer = setTimeout(renderMatch, 3000); });
}
$("btn-rescan").onclick = () => { manualJob = null; loadJob(true); };

let scan = null, scanSeq = 0;

function setScores(before) {
  $("score-before").textContent = before;
  $("after-box").hidden = true; $("score-arrow").hidden = true;   // the after-score only appears once a resume is really tailored
}

$("btn-ai-scan").onclick = () => runScan(true);

// ---------- Before you apply: years, visa, work mode and notice period found in the job text ----------
function renderFit() {
  const years = profile.work.some(w => w.start) ? Number(AegisAutofillData.yearsOfExperience(profile.work)) : null;
  const found = AegisAutofillData.isEmpty(profile) || job.text.length < 60 ? [] : AegisFit.check(job.text, { profile, totalYears: years });
  $("fit-card").hidden = !found.length;
  $("fit-list").replaceChildren(...found.map(f => {
    const d = tag("details", "fit " + f.level);
    d.append(tag("summary", "", f.text), tag("blockquote", "", f.quote));
    return d;
  }));
}

function renderMatch() {
  showAllUses = false;
  renderFit();
  $("tailor-result").hidden = true;
  $("btn-ai-scan").hidden = true;
  $("jd-count").textContent = job.text ? `(${job.text.length} characters)` : "";
  if (AegisAutofillData.isEmpty(profile) || job.text.length < 60) {
    scanSeq++; scan = null;
    $("kw-wrap").hidden = true; $("kw-empty").hidden = false;
    $("kw-empty").textContent = AegisAutofillData.isEmpty(profile) ? "Add your resume once. I'll do the rest." : "Open a job post and I'll show how you match.";
    $("btn-tailor").disabled = true; $("score-src").textContent = ""; $("fix-note").textContent = "";
    setScores("--");
    return;
  }
  runScan();
}

// Runs on every panel open / job change with a free local keyword match (or a saved AI result).
// The AI is called only from the "Run AI scan" button, to protect free-tier limits.
async function runScan(useAi = false) {
  $("btn-ai-scan").hidden = true;
  const seq = ++scanSeq;
  $("kw-wrap").hidden = true; $("kw-empty").hidden = false;
  $("kw-empty").innerHTML = 'Reading the job against your resume…<div class="progress"></div>';
  $("btn-tailor").disabled = true; $("score-src").textContent = ""; $("fix-note").textContent = "";
  setScores("…");
  const res = await chrome.runtime.sendMessage({ action: "SCAN_JOB", jobText: job.text, useAi, baseId }).catch(e => ({ success: false, error: e.message }));
  if (seq !== scanSeq) return;   // a newer scan started
  if (!res?.success || !(res.matched.length + res.gaps.length)) {
    scan = null; setScores("--");
    $("kw-empty").textContent = res?.error ? "Scan failed: " + res.error : "Could not find clear requirements in this job description.";
    return;
  }
  scan = res;
  renderUses();
  $("kw-wrap").hidden = false; $("kw-empty").hidden = true;
  $("btn-tailor").disabled = false;
  $("matched-chips").innerHTML = res.matched.map(k => `<span class="chip">${escHtml(k)}</span>`).join("") || '<span class="muted">None yet</span>';
  $("gap-chips").innerHTML = res.gaps.map((g, i) => {
    const head = g.nice && !res.gaps[i - 1]?.nice ? '<span class="chip-head">Nice to have (counts half)</span>' : "";
    const tip = g.status === "related" ? "Backed by your resume: " + g.evidence : g.status === "quick" ? "Quick to learn (hours to a few days). Be ready to explain the basics in an interview." : "Hard to pick up fast and no evidence in your resume. Not added unless you tap it.";
    return `${head}<span class="chip gap ${g.status === "quick" && !AegisSkills.state(uses, g.term) ? "quick" : ""} ${excluded.has(g.term) ? "off" : ""}" data-k="${escHtml(g.term)}" title="${escHtml(tip)}">${escHtml(g.term)}</span>`;
  }).join("") || '<span class="muted">No gaps. Your resume already covers this JD.</span>';
  applyMode(res);
  $("matched-n").textContent = `(${res.matched.length})`;
  const rel = res.gaps.filter(g => g.status === "related").length, miss = res.gaps.filter(g => g.status === "missing").length;
  if (res.source === "ai") {
    $("score-src").textContent = "Scored by AI from your resume text";
    $("fix-note").textContent = res.gaps.length ? `${rel} gaps are backed by your resume, ${res.gaps.filter(g => g.status === "quick").length} are quick to learn.` + (miss ? ` ${miss} hard ones are skipped in Safe (tap to force).` : "") : "";
  } else {
    const failed = res.aiNote && !["no-key", "on-demand"].includes(res.aiNote);
    $("btn-ai-scan").hidden = res.aiNote === "no-key";
    $("score-src").textContent = failed ? "AI is resting (limit or key). Showing a keyword match for now." : "Keyword match only";
    if (failed) {
      const lines = res.aiNote.split(" | ").map(l => l.slice(0, 140));
      $("fix-note").replaceChildren(...lines.flatMap(l => { const d = document.createElement("div"); d.textContent = l; return [d]; }));
      const b = document.createElement("button"); b.className = "linkish"; b.textContent = "Fix keys in Settings"; b.onclick = () => openEditor("settings");
      $("fix-note").append(b);
    } else $("fix-note").textContent = res.aiNote === "on-demand" ? "" : "Add an AI key in Settings for an AI score.";
  }
  updateScores();
  showTailored();
}

const tailorMode = () => document.querySelector('input[name="mode"]:checked')?.value || "safe";
// Safe: gaps with no evidence are left out, unless the user said they used or learned them. All: every gap is added.
const isHard = g => g.status === "missing" && !AegisSkills.state(uses, g.term);
function applyMode(res = scan) {
  if (!res) return;
  excluded = new Set(tailorMode() === "all" ? [] : res.gaps.filter(isHard).map(g => g.term));
  drawGaps(res);
  updateScores();
}
// Repaints the gap chips and the Safe/All line from what is chosen now. The user's own taps on chips are kept.
function drawGaps(res = scan) {
  if (!res) return;
  const byTerm = new Map(res.gaps.map(g => [g.term, g]));
  document.querySelectorAll("#gap-chips .chip.gap").forEach(c => {
    c.classList.toggle("off", excluded.has(c.dataset.k));
    c.classList.toggle("quick", byTerm.get(c.dataset.k)?.status === "quick" && !AegisSkills.state(uses, c.dataset.k));
  });
  const open = res.gaps.filter(g => !AegisSkills.state(uses, g.term)), told = res.gaps.length - open.length;
  const rel = open.filter(g => g.status === "related").length + told, quick = open.filter(g => g.status === "quick").length, miss = open.filter(isHard).length;
  $("mode-note").textContent = !res.gaps.length ? "" : tailorMode() === "all"
    ? `All adds all ${res.gaps.length} gaps to Skills and Summary, including ${miss} with no evidence. Jobs and projects only get skills you confirm.`
    : `Safe adds ${rel} backed + ${quick} quick-to-learn gaps. Skips ${miss} hard ones.${res.source === "ai" ? "" : " (local check)"}`;
}
document.querySelectorAll('input[name="mode"]').forEach(r => r.addEventListener("change", () => applyMode()));

// ---------- Where did you use these? One tap per place; the answer is remembered for every later job ----------
const currentResume = () => bases.find(b => b.id === baseId)?.data || AegisAutofillData.toResumeProfile(profile);
let showAllUses = false;
// Chrome hands stored objects back with their keys in another order, so compare the content only. Otherwise the
// panel would take its own save for a change from outside and redraw the list under the user's finger.
const usesText = u => Object.entries(u || {}).map(([k, v]) => `${k}:${v.learned ? "learned" : (v.places || []).map(p => `${p.kind}/${p.name}/${p.role}`).sort().join(";")}`).sort().join("|");
function useRow(term, places) {
  const row = tag("div", "use"), opts = tag("div", "use-opts");
  row.append(tag("b", "", term), opts);
  let draw = () => {
    const mine = AegisSkills.get(uses, term), learned = AegisSkills.state(uses, term) === "learned";
    const btn = (label, on, cls, click) => { const b = tag("button", "use-opt " + cls, label); b.type = "button"; b.title = label; b.setAttribute("aria-pressed", String(on)); b.onclick = click; return b; };
    const put = async next => {
      const latest = (await chrome.storage.local.get("skillUses")).skillUses || {};   // another window may have answered too
      uses = next(latest); await chrome.storage.local.set({ skillUses: uses });
      const gap = scan?.gaps.find(g => g.term === term);
      if (AegisSkills.state(uses, term)) excluded.delete(term); else if (gap && isHard(gap) && tailorMode() === "safe") excluded.add(term);
      draw(); drawGaps();
    };
    opts.replaceChildren(
      ...places.map(p => btn(p.label, !!mine?.places?.some(x => AegisSkills.samePlace(x, p)), "", () => put(u => AegisSkills.togglePlace(u, term, p)))),
      btn("Only learned it", learned, "learned", () => put(u => AegisSkills.toggleLearned(u, term))));
  };
  const more = tag("div"), base = draw;
  row.append(more);
  const redraw = () => {
    base();
    const used = AegisSkills.get(uses, term)?.places || [], on = places.filter(p => used.some(x => AegisSkills.samePlace(x, p)));
    more.replaceChildren();
    if (on.length) { const b = tag("button", "linkish", "Write a line about it"); b.onclick = () => more.replaceChildren(bulletForm("uses", term, on, redraw)); more.append(isDrafting("uses", term) ? bulletForm("uses", term, on, redraw) : b); }
  };
  draw = redraw;
  draw();
  return row;
}

// ---------- A new bullet from the user's own words. Saved to the resume only when they press Add ----------
let draftLine = null;         // the form being filled in: { from, term, baseId, place, words, out }. The panel redraws on every tab switch, so it is kept here
let lastLine = null;          // { term, place, text, baseId } of the line added last, for Undo
const isDrafting = (from, term) => !!draftLine && draftLine.from === from && draftLine.term === term && draftLine.baseId === baseId;
function bulletForm(from, term, places, onClose) {
  const kept = isDrafting(from, term) ? draftLine : null;
  const d = draftLine = kept || { from, term, baseId, place: places[0], words: "", out: null };
  const close = () => { if (draftLine === d) draftLine = null; onClose(); };
  const box = tag("div", "line-form"), where = document.createElement("select"), words = document.createElement("textarea"), out = document.createElement("textarea");
  const label = (text, el) => { const l = tag("label", "", text); l.append(el); return l; };
  places.forEach((p, i) => { const o = tag("option", "", p.label); o.value = i; where.append(o); });
  words.rows = 2; words.maxLength = 300; words.placeholder = `Example: set up a test environment with ${term}`;
  out.rows = 3; out.maxLength = 300;
  const note = tag("div", "switch-note"), result = tag("div"), len = tag("span", "muted");
  note.setAttribute("role", "status");
  const say2 = t => { note.textContent = t; note.hidden = !t; };
  const btn = (text, cls, click) => { const b = tag("button", cls, text); b.type = "button"; b.onclick = click; return b; };
  const place = () => places[+where.value || 0];
  where.value = Math.max(0, places.findIndex(p => AegisSkills.samePlace(p, d.place))); words.value = d.words;
  where.addEventListener("change", () => { d.place = place(); });
  words.addEventListener("input", () => { d.words = words.value; });
  const count = () => { d.out = out.value; len.textContent = `${out.value.trim().length} characters` + (out.value.trim().length > 118 ? ", takes two printed lines" : ""); };
  out.addEventListener("input", count);
  const show = (text, msg = "") => { out.value = text; result.hidden = false; count(); say2(msg); };
  const ready = () => { if (words.value.trim().split(/\s+/).length >= 3) return true; say2("Write at least 3 words about what you did."); words.focus(); return false; };
  const ai = btn("Write it for me (1 AI call)", "ghost small", async () => {
    if (!ready()) return;
    ai.disabled = true; ai.textContent = "Writing…";
    const res = await chrome.runtime.sendMessage({ action: "DRAFT_BULLET", term, words: words.value, place: place(), baseId }).catch(e => ({ success: false, error: e.message }));
    ai.disabled = false; ai.textContent = "Write it for me (1 AI call)";
    if (!res?.success) { say2(res?.error || "Could not write it. Use your own words."); return; }
    show(res.text, res.ok ? (res.check.length ? `Check this, you did not write it: ${res.check.join(", ")}` : "") : res.note);
  });
  const own = btn("Use my words", "ghost small", () => { if (ready()) show(AegisBulletDraft.tidy(words.value, AegisBulletDraft.bulletsAt(currentResume(), place()))); });
  const add = btn("Add to my resume", "solid small", async () => {
    const text = out.value.replace(/\s+/g, " ").trim(), p = place();
    if (text.split(" ").length < 3) { say2("This line is too short."); return; }
    add.disabled = true;
    const res = await chrome.runtime.sendMessage({ action: "SAVE_BULLET", place: p, text, baseId }).catch(e => ({ success: false, error: e.message }));
    add.disabled = false;
    if (!res?.success) { say2(res?.error || "Could not add it."); return; }
    if (draftLine === d) draftLine = null;
    lastLine = { term, place: p, text, baseId };
    await loadProfile(); renderMatch();
    say(`Added to ${p.label} in ${res.resume}. Tailor again to use it.`, "ok");
  });
  const row1 = tag("div", "line-btns"), row2 = tag("div", "line-btns");
  row1.append(ai, own, btn("Cancel", "linkish", close)); row2.append(add, len);
  result.hidden = true; note.hidden = true;
  result.append(label("Your new line (edit it if needed)", out), row2);
  if (places.length > 1) box.append(label("Where", where));
  box.append(label(`What did you do with ${term}? A few words, any language`, words), row1, note, result);
  if (d.out !== null) show(d.out);
  if (!kept) setTimeout(() => words.focus(), 0);
  return box;
}
// Shown until the panel closes, so a wrong line can be taken back with one tap.
function undoRow() {
  const row = tag("div", "muted"), b = tag("button", "linkish", "Undo"), l = lastLine;
  row.append(`Added to ${l.place.label}: "${l.text}" `, b);
  b.onclick = async () => {
    b.disabled = true;
    const res = await chrome.runtime.sendMessage({ action: "SAVE_BULLET", place: l.place, text: l.text, baseId: l.baseId, remove: true }).catch(e => ({ success: false, error: e.message }));
    if (!res?.success) { b.disabled = false; say(res?.error || "Could not undo.", "err"); return; }
    lastLine = null; await loadProfile(); renderMatch(); say("Line removed.", "ok");
  };
  return row;
}

function renderUses() {
  const box = $("use-box"), places = AegisSkills.places(currentResume());
  const terms = scan ? [...new Set([...scan.gaps.map(g => g.term), ...(scan.unplaced || [])])] : [];
  const undo = lastLine && lastLine.baseId === baseId ? [undoRow()] : [];
  box.hidden = !places.length || !terms.length && !undo.length;
  if (box.hidden) { box.replaceChildren(); return; }
  if (!terms.length) { box.replaceChildren(...undo); return; }
  const open = terms.filter(t => !AegisSkills.state(uses, t)), done = terms.filter(t => AegisSkills.state(uses, t)), MAX = 5;
  const kids = [tag("div", "group", "Where did you use these?"), tag("div", "muted", "Tap every place that is true. Only then is a skill written into that job or project. Not used it? Leave it empty.")];
  (showAllUses ? open : open.slice(0, MAX)).forEach(t => kids.push(useRow(t, places)));
  if (!open.length) kids.push(tag("div", "muted", "All answered for this job."));
  if (open.length > MAX && !showAllUses) { const more = tag("button", "linkish", `Show ${open.length - MAX} more`); more.onclick = () => { showAllUses = true; renderUses(); }; kids.push(more); }
  if (done.length) { const d = tag("details"); d.open = done.some(t => isDrafting("uses", t)); d.append(tag("summary", "", `Answered (${done.length})`), ...done.map(t => useRow(t, places))); kids.push(d); }
  box.replaceChildren(...undo, ...kids);
}

function selectedGaps() { return scan ? scan.gaps.map(g => g.term).filter(k => !excluded.has(k)) : []; }

function updateScores() {
  if (!scan) return;
  setScores(scan.score + "%");
}

$("gap-chips").addEventListener("click", e => {
  const chip = e.target.closest(".chip.gap");
  if (!chip) return;
  const k = chip.dataset.k;
  excluded.has(k) ? excluded.delete(k) : excluded.add(k);
  chip.classList.toggle("off", excluded.has(k));
  updateScores();
});

const escHtml = t => String(t).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// ---------- Autofill + completion (across top frame & embedded iframes) ----------
function renderCompletion(res) {
  $("completion").hidden = false;
  $("completion-pct").textContent = res.percent + "%";
  $("completion-bar").style.width = res.percent + "%";
  const req = res.items.filter(i => i.required), opt = res.items.filter(i => !i.required);
  const row = i => `<div class="item ${i.filled ? "ok" : "no"}" data-id="${i.id}" data-frame="${i.frameId ?? 0}"><span class="mark">${i.filled ? "✓" : "–"}</span>${i.label.replace(/[<>&]/g, "")}</div>`;
  $("completion-body").innerHTML =
    (req.length ? `<div class="sec">Required (${res.requiredFilled}/${req.length})</div>${req.map(row).join("")}` : "") +
    (opt.length ? `<div class="sec">Optional</div>${opt.map(row).join("")}` : "") +
    (res.items.length ? `<div class="muted" style="margin-top:8px">– means unsure. Click a field to find it on the page.</div>` : `<div class="muted">No fillable fields found on this page.</div>`);
}

$("completion-body").addEventListener("click", async e => {
  const item = e.target.closest(".item");
  if (!item || !currentTab?.id) return;
  const frameId = Number(item.dataset.frame || 0);
  const id = +item.dataset.id;
  const res = await sendToTab(currentTab.id, { action: "LOCATE_FIELD", id }, frameId);
  if (!res?.success) {
    chrome.scripting.executeScript({
      target: { tabId: currentTab.id, frameIds: [frameId] },
      func: fieldId => window.__aegisLocateField?.(fieldId),
      args: [id]
    }).catch(() => {});
  }
});
$("completion-toggle").onclick = () => { $("completion-body").hidden = !$("completion-body").hidden; };

// Never run in ad/tracker iframes: pick the trusted frames first, then run only there.
async function trustedFrames(tabId) {
  const frames = await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, func: () => location.hostname });
  const topHost = frames.find(f => f.frameId === 0)?.result;
  return frames.filter(f => f.frameId === 0 || AegisAutofillData.isTrustedFrame(f.result, topHost)).map(f => f.frameId);
}

// Runs func in those frames; injects the page scripts first where they are missing (func returns { __missing: true }).
async function runInTrustedFrames(tabId, func, args = []) {
  let frameIds;
  try { frameIds = await trustedFrames(tabId); } catch (e) { return null; }
  const runInFrames = () => chrome.scripting.executeScript({ target: { tabId, frameIds }, func, args });

  let results;
  try {
    results = await runInFrames();
  } catch (e) {
    return null;
  }

  if (results.some(r => r.result?.__missing)) {
    const injected = await Promise.all(frameIds.map(id => ensureContentScripts(tabId, false, id)));
    const ok = injected.some(Boolean);
    if (!ok) return null;
    results = await runInFrames().catch(() => null);
    if (!results) return null;
  }
  return results;
}

async function runAutofillAcrossFrames(tabId, jobContext, coverLetterText = "") {
  const results = await runInTrustedFrames(tabId,
    (ctx, extra) => (typeof window.__aegisRunAutofill === "function" ? window.__aegisRunAutofill(ctx, extra) : { __missing: true }),
    [jobContext || "", { coverLetterText, company: job.company || "" }]);
  if (!results) return null;
  const allItems = [], hints = [], unanswered = [];
  let fromSaved = 0, filled = 0, total = 0, required = 0, requiredFilled = 0;
  for (const r of results) {
    const res = r.result;
    if (!res || res.__missing) continue;
    filled += res.filled || 0;
    total += res.total || 0;
    required += res.required || 0;
    requiredFilled += res.requiredFilled || 0;
    fromSaved += res.fromSaved || 0;
    hints.push(...(res.hints || []));
    unanswered.push(...(res.unanswered || []));
    (res.items || []).forEach(it => allItems.push({ ...it, frameId: r.frameId }));
  }
  return {
    success: true,
    filled,
    total,
    required,
    requiredFilled,
    percent: required ? Math.round(100 * requiredFilled / required) : 100,
    items: allItems, fromSaved, hints, unanswered
  };
}

$("btn-autofill").onclick = async () => {
  if (AegisAutofillData.isEmpty(profile)) { say("Import your resume or fill your information first.", "err"); return; }
  const tab = await activeTab();
  if (!tab?.id) return;
  currentTab = tab;
  const btn = $("btn-autofill");
  btn.disabled = true; btn.textContent = "Filling…";
  say("");
  const res = await runAutofillAcrossFrames(tab.id, job.text, coverForJob()?.text || "");
  btn.disabled = false; btn.textContent = "Autofill";
  if (!res?.success) { say("Could not reach this page. Reload the tab and try again.", "err"); return; }
  renderCompletion(res);
  renderHints(res.hints);
  await keepUnanswered(res.unanswered);
  say(`Filled ${res.filled} field(s).` + (res.fromSaved ? ` ${res.fromSaved} from your saved answers.` : ""), "ok");
};

// Questions Autofill left blank wait in the editor until the user answers them.
async function keepUnanswered(items) {
  const store = await chrome.storage.local.get(["answerBank", "pendingQuestions"]);
  let host = "";
  try { host = new URL(currentTab.url).hostname.replace(/^www\./, ""); } catch (e) {}
  const pendingQuestions = AegisAnswers.addPending(store.pendingQuestions, store.answerBank, items,
    { company: $("in-company").value.trim(), host });
  await chrome.storage.local.set({ pendingQuestions });
  await showPending();
}

async function showPending() {
  const store = await chrome.storage.local.get(["answerBank", "pendingQuestions"]);
  const n = AegisAnswers.openPending(store.pendingQuestions, store.answerBank).length;
  $("btn-pending").hidden = !n;
  $("btn-pending").textContent = `${n} question${n === 1 ? "" : "s"} waiting for your answer`;
}

// ---------- Saved answers ----------
// Answers written for another company, or for a similar question, are only shown. The user decides.
function renderHints(hints) {
  const kids = (hints || []).map(x => {
    const row = tag("div", "ans"), body = tag("span");
    body.append(tag("b", "", x.label), tag("small", "", `You answered "${x.q}"${x.company ? ` for ${x.company}` : ""}: ${x.a.length > 160 ? x.a.slice(0, 160) + "…" : x.a}`));
    const copy = tag("button", "linkish", "Copy");
    copy.onclick = async () => { await navigator.clipboard.writeText(x.a); copy.textContent = "Copied"; };
    row.append(body, copy);
    return row;
  });
  $("hint-body").replaceChildren(...(kids.length ? [tag("div", "sec", "Similar answers you saved"), tag("div", "muted", "Not used automatically: they were for another company or a slightly different question."), ...kids] : []));
}

const readBank = async () => (await chrome.storage.local.get("answerBank")).answerBank || [];
let offered = "";             // what the card currently lists
const declined = new Set();   // answers the user chose not to keep: not offered again on their own
const answerId = x => `${x.q}\n${x.a}`;
function closeAnswers() { offered = ""; $("answers-card").hidden = true; $("answers-card").replaceChildren(); }

// auto: the page reported a new answer. Stay silent unless there is something new to offer.
async function offerAnswers(auto) {
  const tab = await activeTab();
  if (!tab?.id) return;
  const company = $("in-company").value.trim();
  const results = await runInTrustedFrames(tab.id, () => (typeof window.__aegisReadAnswers === "function" ? window.__aegisReadAnswers() : { __missing: true }));
  if (!results) { if (!auto) say("Could not reach this page. Reload the tab and try again.", "err"); return; }
  const bank = await readBank();
  const found = results.flatMap(r => (Array.isArray(r.result) ? r.result : []))
    .map(x => ({ ...x, company: AegisAnswers.scopeFor(x.q, x.a, company) }))
    .filter(x => AegisAnswers.find(bank, x.q, company)?.answer !== x.a && !(auto && declined.has(answerId(x))));
  if (!found.length) { closeAnswers(); if (!auto) say("No new answers on this page. Answer the form's questions first, then save them here."); return; }
  const listing = found.map(answerId).join("\n\n");
  if (auto && listing === offered) return;   // unchanged: keep the user's ticks
  offered = listing;
  if (!auto) say("");
  const rows = found.map(x => {
    const box = tag("input"); box.type = "checkbox"; box.checked = true;
    const body = tag("span");
    body.append(tag("b", "", x.q), tag("small", "", x.a.length > 160 ? x.a.slice(0, 160) + "…" : x.a), tag("small", "", x.company ? `Only for ${x.company}` : "For any company"));
    const row = tag("label", "ans"); row.append(box, body);
    return { row, box, x };
  });
  const save = tag("button", "solid small", "Save selected"), cancel = tag("button", "ghost small", "Cancel"), acts = tag("div", "ans-acts");
  cancel.onclick = () => { rows.forEach(r => declined.add(answerId(r.x))); closeAnswers(); };
  save.onclick = async () => {
    rows.filter(r => !r.box.checked).forEach(r => declined.add(answerId(r.x)));
    const pick = rows.filter(r => r.box.checked);
    if (!pick.length) { closeAnswers(); return; }
    const answerBank = pick.reduce((b, r) => AegisAnswers.put(b, r.x), await readBank());
    await chrome.storage.local.set({ answerBank });
    closeAnswers();
    say(`Saved ${pick.length} answer${pick.length === 1 ? "" : "s"}. Autofill uses them next time. Edit them in Settings, under Saved answers.`, "ok");
  };
  acts.append(save, cancel);
  $("answers-card").replaceChildren(tag("div", "group", auto ? "Save these answers?" : "Answers on this page"), ...rows.map(r => r.row), acts);
  $("answers-card").hidden = false;
}
$("btn-read-answers").onclick = () => offerAnswers(false);

chrome.runtime.onMessage.addListener((msg, sender) => {
  if (msg?.action === "PAGE_ANSWERED" && sender.tab?.id === currentTab?.id) offerAnswers(true);
});

// ---------- Tailor ----------
// The one signature moment: the score climbs from where you were to where you are.
function countUp(el, from, to) {
  el.classList.remove("pop");
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) { el.textContent = to + "%"; return; }
  el.textContent = from + "%";
  const start = performance.now();
  const step = now => {
    const k = Math.min(1, Math.max(0, (now - start) / 600));
    el.textContent = Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3))) + "%";
    if (k < 1) requestAnimationFrame(step); else el.classList.add("pop");
  };
  requestAnimationFrame(step);
}
// The tailored resume opens in its own tab, so the panel leaves this job for a moment. The result is kept per job
// (until the panel closes) and shown again when the user comes back.
const tailored = new Map();
function showTailored(fresh = false) {
  const kept = tailored.get(job.url);
  if (!kept || kept.text !== job.text) return;
  const { res, company } = kept;
  $("after-label").textContent = "After tailoring";
  $("after-box").hidden = false; $("score-arrow").hidden = false;
  if (fresh) countUp($("score-after"), res.before, res.after); else $("score-after").textContent = res.after + "%";
  const r = $("tailor-result");
  r.hidden = false;
  const why = res.usedAI ? "" : res.aiNote && res.aiNote !== "no-key"
    ? ` AI failed (${res.aiNote.slice(0, 70)}), so simple wording rules were used.`
    : " No AI key, so simple wording rules were used.";
  const done = document.createElement("b");
  done.textContent = `Done. Your resume${company ? " for " + company : ""} is ready.`;
  r.replaceChildren(done, document.createTextNode(
    (res.total ? `${res.hit} of ${res.total} job keywords are on it.` : "") + (res.placed?.length ? ` Written into your work: ${res.placed.map(p => `${p.term} (${p.where})`).join(", ")}.` : "") + why));
  if (res.coverage?.length) {
    const d = tag("details"); d.open = true;
    d.append(tag("summary", "", "Where each skill went"), AegisCoverage.table(res.coverage));
    r.append(d);
    // Skills the user used, but no line of that job or project is about them: offer to write one.
    const places = AegisSkills.places(currentResume());
    const noLine = res.coverage.map(c => {
      const used = AegisSkills.get(uses, c.term)?.places || [];
      return { term: c.term, at: places.filter(p => used.some(x => AegisSkills.samePlace(x, p)) && !c[p.kind === "project" ? "projects" : "experience"]) };
    }).filter(x => x.at.length);
    if (noLine.length) {
      const box = tag("div", "no-line"), slot = tag("div"), opts = tag("div", "use-opts");
      box.append(tag("b", "", "You used these, but no line says so"), tag("div", "muted", "Write one in a few words. It is added to your resume for every later job."), opts, slot);
      noLine.forEach(({ term, at }) => { const b = tag("button", "use-opt", term); b.type = "button"; const open = () => slot.replaceChildren(bulletForm("result", term, at, () => slot.replaceChildren())); b.onclick = open; if (isDrafting("result", term)) open(); opts.append(b); });
      r.insertBefore(box, d);
    }
  }
}
$("btn-tailor").onclick = async () => {
  if (AegisAutofillData.isEmpty(profile)) { say("Import your resume first.", "err"); return; }
  readJobInputs();
  const btn = $("btn-tailor");
  btn.disabled = true; btn.textContent = "Tailoring…";
  const res = await chrome.runtime.sendMessage({
    action: "TAILOR_RESUME", jobText: job.text, targetRole: job.role, targetCompany: job.company, url: job.url, addKeywords: selectedGaps(), mode: tailorMode(), gapStatus: Object.fromEntries((scan?.gaps || []).map(g => [g.term, g.status])), baseId, requirements: scan?.requirements || []
  });
  btn.disabled = false; btn.textContent = "Tailor Resume";
  if (!res?.success) {
    say(res?.error || "Tailoring failed.", "err");
    if (/empty/i.test(res?.error || "")) openEditor("documents");
    return;
  }
  tailored.set(job.url, { res, text: job.text, company: job.company });
  showTailored(true);
  chrome.runtime.sendMessage({ action: "OPEN_RESUME_VIEWER", mode: "tailored", company: job.company, role: job.role });
};

// ---------- Cover letter ----------
$("btn-cover").onclick = async () => {
  readJobInputs();
  if (!job.text || job.text.length < 80) { say("Paste the job description first.", "err"); return; }
  const btn = $("btn-cover");
  btn.disabled = true; btn.textContent = "Writing…";
  const res = await chrome.runtime.sendMessage({ action: "COVER_LETTER", jobText: job.text, role: job.role, company: job.company, url: job.url, baseId });
  btn.disabled = false;
  if (!res?.success) { say(res?.error || "Could not generate.", "err"); return; }
  await loadProfile();
  say("Cover letter ready for this job. Autofill will use it for cover letter boxes.", "ok");
};
$("cover-text").addEventListener("change", async () => {
  const c = coverForJob();
  if (!c) return;
  const list = (await chrome.storage.local.get("coverLetters")).coverLetters || [];
  const mine = AegisTracker.findCover(list, c);
  if (mine) { mine.text = $("cover-text").value; await chrome.storage.local.set({ coverLetters: list }); }
});
$("btn-copy-cover").onclick = async () => { await navigator.clipboard.writeText($("cover-text").value); say("Copied.", "ok"); };

// ---------- Navigation ----------
const openEditor = (section, setup) => chrome.runtime.sendMessage({ action: "OPEN_EDITOR", section, setup });
$("btn-settings").onclick = () => openEditor("settings");
$("btn-addkey").onclick = () => openEditor("settings");
$("row-info").onclick = () => openEditor("personal");
$("row-resume").onclick = () => openEditor("documents");
$("row-tracker").onclick = () => chrome.runtime.sendMessage({ action: "OPEN_TRACKER" });
$("btn-pending").onclick = () => openEditor("answers");
$("btn-setup").onclick = () => openEditor("", true);
$("btn-another").onclick = () => { $("completion").hidden = true; say(""); manualJob = null; loadJob(true); };

// ---------- Live updates ----------
chrome.tabs.onActivated.addListener(() => loadJob());
chrome.windows?.onFocusChanged?.addListener(winId => {
  if (winId !== chrome.windows.WINDOW_ID_NONE) loadJob();
});
chrome.tabs.onUpdated.addListener((id, info) => {
  if (currentTab?.id !== id) return;
  if (info.url) {
    clearTimeout(navDebounceTimer);
    navDebounceTimer = setTimeout(() => loadJob(true), 650);
  } else if (info.status === "complete") {
    clearTimeout(navDebounceTimer);
    loadJob(true);
  }
});
const resumeSig = p => JSON.stringify(AegisAutofillData.toResumeProfile(p));
chrome.storage.onChanged.addListener(async (c, area) => {
  if (area !== "local") return;
  if (c.answerBank || c.pendingQuestions) showPending();
  if (c.applications) setTracker(c.applications.newValue || []);
  if (c.outreach) { messages = c.outreach.newValue || []; renderMessage(); }
  if (c.skillUses && usesText(c.skillUses.newValue) !== usesText(uses)) { uses = c.skillUses.newValue || {}; renderUses(); drawGaps(); }
  if (c.coverLetters) { covers = c.coverLetters.newValue || []; renderCover(); }
  if (c.baseResumes || c.selectedBaseId) { const before = baseId; await loadProfile(); if (before !== baseId) renderMatch(); }
  if (c.aiConfig || c.keyCooldown || c.aiUsage) refreshMeter();
  if (!c.autofillProfile && !c.aiConfig) return;
  const prevSig = resumeSig(profile);
  await loadProfile();
  if (c.aiConfig || resumeSig(profile) !== prevSig) renderMatch(); else renderFit();
});

(async function init() {
  await loadProfile();
  refreshMeter();
  await showPending();
  await loadJob();
})();
