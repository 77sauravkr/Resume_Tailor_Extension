// tracker.js - application tracker page: status per job, notes, and saved tailored-resume versions.
const T = AegisTracker;
const $ = id => document.getElementById(id);
let apps = [], hist = [], bases = [];

const pad = n => String(n).padStart(2, "0");
const isoLocal = t => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const fromIsoLocal = v => { const [y, m, d] = v.split("-").map(Number); return new Date(y, m - 1, d, 12).getTime(); };   // noon, so DST never shifts the day
const fmt = t => t ? new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "";
function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "text") e.textContent = v; else if (k === "class") e.className = v; else if (k.startsWith("on")) e[k] = v; else e.setAttribute(k, v);
  }
  kids.flat().forEach(c => c != null && e.append(c));
  return e;
}
// Job links come from web pages: only open http(s).
const safeUrl = u => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.href : ""; } catch { return ""; } };

async function save(patch) { await chrome.storage.local.set(patch); }
async function load() {
  const s = await chrome.storage.local.get(["applications", "resumeHistory", "baseResumes"]);
  apps = s.applications || []; hist = s.resumeHistory || []; bases = s.baseResumes || [];
  render();
}

function render() {
  $("n-apps").textContent = apps.length ? `(${apps.length})` : "";
  $("n-hist").textContent = hist.length ? `(${hist.length})` : "";
  $("n-bases").textContent = bases.length ? `(${bases.length})` : "";
  const sum = $("summary"); sum.replaceChildren();
  const due = T.dueCount(apps);
  if (due) sum.append(el("span", { class: "pill due" }, "Follow-ups due", el("b", { text: String(due) })));
  T.STATUSES.forEach(s => { const n = apps.filter(a => a.status === s).length; if (n) sum.append(el("span", { class: "pill" }, s, el("b", { text: String(n) }))); });

  const list = $("apps"); list.replaceChildren();
  $("apps-empty").hidden = apps.length > 0;
  for (const a of apps) {
    const link = safeUrl(a.url);
    const title = el("h3", {}, link ? el("a", { href: link, target: "_blank", rel: "noopener noreferrer", text: a.company || "Unknown company" }) : (a.company || "Unknown company"), " · ", a.role || "Untitled role", T.followUpDue(a) ? el("span", { class: "badge", text: "Follow up" }) : null);
    const bits = [a.appliedAt ? "Applied " + fmt(a.appliedAt) : "Added " + fmt(a.createdAt)];
    const ver = hist.find(h => h.id === a.resumeId);
    if (ver) bits.push("Resume from " + fmt(ver.at));
    const sel = el("select", { "aria-label": "Status", class: "s-" + a.status }, T.STATUSES.map(s => { const o = el("option", { value: s, text: s }); if (s === a.status) o.selected = true; return o; }));
    sel.onchange = async () => { apps = T.setStatus(apps, a.id, sel.value); await save({ applications: apps }); render(); };
    const notes = el("textarea", { rows: "2", placeholder: "Notes (contact, deadline, follow-up…)", "aria-label": "Notes" });
    notes.value = a.notes || "";
    notes.onchange = async () => { a.notes = notes.value; await save({ applications: apps }); };
    const fu = el("label", { class: "fu" }, "Follow up", el("input", { type: "date", "aria-label": "Follow-up date" }));
    fu.querySelector("input").value = a.followUpAt ? isoLocal(a.followUpAt) : "";
    fu.querySelector("input").onchange = async e => { apps = T.setFollowUp(apps, a.id, e.target.value ? fromIsoLocal(e.target.value) : null); await save({ applications: apps }); render(); };
    const acts = el("div", { class: "acts" },
      a.score != null ? el("span", { class: "score", text: a.score + "% match" }) : null,
      sel, fu,
      ver ? el("button", { class: "ghost", text: "Open resume", onclick: () => chrome.runtime.sendMessage({ action: "OPEN_HISTORY", id: ver.id }) }) : null,
      el("button", { class: "ghost danger", text: "Remove", onclick: async () => { if (!confirm("Remove this application? The saved resume stays in history.")) return; apps = T.removeApplication(apps, a.id); await save({ applications: apps }); render(); } }));
    list.append(el("div", { class: "card" }, el("div", {}, title, el("div", { class: "meta", text: bits.join(" · ") })), acts, notes));
  }

  const hl = $("hist"); hl.replaceChildren();
  $("hist-empty").hidden = hist.length > 0;
  for (const h of hist) {
    const used = apps.some(a => a.resumeId === h.id);
    hl.append(el("div", { class: "card" },
      el("div", {}, el("h3", { text: `${h.company || "Unknown company"} · ${h.role || "Untitled role"}` }), el("div", { class: "meta", text: fmt(h.at) + (h.score != null ? ` · ${h.score}% match` : "") })),
      el("div", { class: "acts" },
        el("button", { class: "ghost", text: "Open", onclick: () => chrome.runtime.sendMessage({ action: "OPEN_HISTORY", id: h.id }) }),
        el("button", { class: "ghost", text: "Use as base", title: "Save this resume as a base to tailor from", onclick: () => addBase(h.data, `${h.role || "Resume"}`) }),
        el("button", { class: "ghost danger", text: "Delete", onclick: async () => {
          if (!confirm(used ? "This version is linked to an application. Delete it anyway?" : "Delete this saved resume?")) return;
          hist = T.removeHistory(hist, h.id);
          apps = apps.map(a => a.resumeId === h.id ? { ...a, resumeId: null } : a);
          await save({ resumeHistory: hist, applications: apps }); render();
        } }))));
  }
  renderStats();
  renderBases();
  if (!$("view-gaps").hidden) renderGaps();
}

function renderStats() {
  const s = T.stats(apps), box = $("stats"); box.replaceChildren();
  const stat = (n, label, cls = "") => el("div", { class: "stat " + cls }, el("b", { text: String(n) }), el("span", { text: label }));
  box.append(el("div", { class: "stats" },
    stat(s.appliedThisWeek, "Applied this week"), stat(s.applied, "Applied in total"), stat(s.interviews, "Got an interview or offer"),
    stat(s.responseRate == null ? "-" : s.responseRate + "%", "Reached interview"), stat(s.offers, "Offers"), stat(s.followUpsDue, "Follow-ups due", s.followUpsDue ? "bad" : "")));
  const max = Math.max(1, ...s.series.map(w => w.count));
  box.append(el("div", { class: "chart" }, el("h3", { text: "Applications per week (last 8 weeks)" }),
    el("div", { class: "bars", role: "img", "aria-label": "Applications per week: " + s.series.map(w => w.count).join(", ") },
      s.series.map(w => { const bar = el("div", { class: "bar" + (w.count ? "" : " zero") }, el("span", { text: String(w.count) }), el("i"), el("small", { text: fmt(w.start).replace(/ \d{4}$/, "") })); bar.querySelector("i").style.height = Math.round(100 * w.count / max * 0.8) + "%"; return bar; }))));
}

async function renderGaps() {
  const r = await chrome.runtime.sendMessage({ action: "SKILL_GAPS" }), box = $("gaps");
  if (!r?.success) { box.replaceChildren(el("p", { class: "empty", text: "Could not read your jobs. Reload this page." })); return; }
  if (!r.counted) { box.replaceChildren(el("p", { class: "empty", text: "No job text yet. Save, apply to or tailor for a job from the side panel and its skills are counted here." })); return; }
  const row = g => {
    const note = g.state === "used" ? "You told us where you used it, but your main resume does not mention it." : g.state === "learned" ? "You said you learned it. Add it to your Skills line." : "";
    const bar = el("i"); bar.style.width = g.percent + "%";
    return el("div", { class: "gap-row", title: g.companies.slice(0, 12).join(", ") }, el("div", { class: "gap-top" }, el("b", { text: g.skill }), el("span", { text: `${g.jobs} of ${r.counted} jobs` })), el("div", { class: "gap-bar" }, bar), note ? el("small", { text: note }) : null);
  };
  const part = (title, list, max, empty) => {
    const rest = list.slice(max), card = el("div", { class: "chart gap-card" }, el("h3", { text: title }), list.length ? list.slice(0, max).map(row) : el("p", { class: "muted", text: empty }));
    if (rest.length) card.append(el("details", {}, el("summary", { text: `Show ${rest.length} more` }), rest.map(row)));
    return card;
  };
  const top = r.missing.find(g => !g.state);   // not one the user said they already know
  box.replaceChildren(
    ...(top && r.counted > 2 ? [el("p", { class: "gap-lead" }, "Most wanted: ", el("b", { text: top.skill }), `, asked for by ${top.jobs} of ${r.counted} jobs. Of the skills you have not used, this one comes up most.`)] : []),
    el("div", { class: "gap-cols" }, part("Not on your resume", r.missing, 12, "Nothing. Your resume shows every skill these jobs ask for."), part("Already on your resume", r.have, 12, "None yet.")),
    el("p", { class: "muted", text: [r.counted < 5 ? "Track a few more jobs for a clearer picture." : "", r.uncounted ? `${r.uncounted} job${r.uncounted === 1 ? " has" : "s have"} no saved job text and ${r.uncounted === 1 ? "is" : "are"} not counted.` : ""].filter(Boolean).join(" ") }));
}

async function addBase(data, suggested) {
  const name = prompt("Name for this base resume (for example Backend or Full-stack):", suggested);
  if (name === null) return;
  bases = [...bases, T.makeBase(name, data)];
  await save({ baseResumes: bases }); render();
}

function renderBases() {
  const list = $("bases"); list.replaceChildren();
  $("bases-empty").hidden = bases.length > 0;
  for (const b of bases) {
    list.append(el("div", { class: "card" },
      el("div", {}, el("h3", { text: b.name }), el("div", { class: "meta", text: "Saved " + fmt(b.createdAt) })),
      el("div", { class: "acts" }, el("button", { class: "ghost danger", text: "Delete", onclick: async () => {
        if (!confirm(`Delete the base resume "${b.name}"? Resumes already made from it stay in History.`)) return;
        bases = T.removeBase(bases, b.id);
        const cur = (await chrome.storage.local.get("selectedBaseId")).selectedBaseId;
        await save(cur === b.id ? { baseResumes: bases, selectedBaseId: "" } : { baseResumes: bases }); render();
      } }))));
  }
}

function tab(which) {
  const views = { apps: "view-apps", hist: "view-hist", stats: "view-stats", gaps: "view-gaps", bases: "view-bases" };
  for (const [k, v] of Object.entries(views)) { $(v).hidden = k !== which; $("tab-" + k).setAttribute("aria-selected", String(k === which)); }
  $("summary").hidden = which !== "apps";
}
$("tab-apps").onclick = () => tab("apps");
$("tab-hist").onclick = () => tab("hist");
$("tab-stats").onclick = () => tab("stats");
$("tab-gaps").onclick = () => { tab("gaps"); renderGaps(); };
$("tab-bases").onclick = () => tab("bases");

$("add-form").onsubmit = async e => {
  e.preventDefault();
  const company = $("add-company").value.trim(), role = $("add-role").value.trim(), url = safeUrl($("add-url").value.trim());
  if (!company || !role) return;
  const now = Date.now();
  apps.unshift({ id: now.toString(36) + Math.random().toString(36).slice(2, 7), company, role, url, status: "Saved", score: null, resumeId: null, notes: "", createdAt: now, updatedAt: now, appliedAt: null, followUpAt: null });
  await save({ applications: apps });
  e.target.reset(); render();
};

$("btn-base-main").onclick = async () => {
  const p = (await chrome.storage.local.get("autofillProfile")).autofillProfile;
  const prof = AegisAutofillData.normalize(p);
  if (AegisAutofillData.isEmpty(prof)) { alert("Import your resume first."); return; }
  addBase(AegisAutofillData.toResumeProfile(prof), "Main resume");
};

$("btn-csv").onclick = () => {
  if (!apps.length) { alert("Nothing to export yet."); return; }
  const url = URL.createObjectURL(new Blob([T.toCsv(apps)], { type: "text/csv;charset=utf-8" }));
  const a = el("a", { href: url, download: `applications-${isoLocal(Date.now())}.csv` });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
};

chrome.storage.onChanged.addListener((c, area) => { if (area === "local" && (c.applications || c.resumeHistory || c.baseResumes)) load(); });
load();
