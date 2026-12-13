// tracker.js - application tracker page: status per job, notes, and saved tailored-resume versions.
const T = AegisTracker;
const $ = id => document.getElementById(id);
let apps = [], hist = [];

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
  const s = await chrome.storage.local.get(["applications", "resumeHistory"]);
  apps = s.applications || []; hist = s.resumeHistory || [];
  render();
}

function render() {
  $("n-apps").textContent = apps.length ? `(${apps.length})` : "";
  $("n-hist").textContent = hist.length ? `(${hist.length})` : "";
  const sum = $("summary"); sum.replaceChildren();
  T.STATUSES.forEach(s => { const n = apps.filter(a => a.status === s).length; if (n) sum.append(el("span", { class: "pill" }, s, el("b", { text: String(n) }))); });

  const list = $("apps"); list.replaceChildren();
  $("apps-empty").hidden = apps.length > 0;
  for (const a of apps) {
    const link = safeUrl(a.url);
    const title = el("h3", {}, link ? el("a", { href: link, target: "_blank", rel: "noopener noreferrer", text: a.company || "Unknown company" }) : (a.company || "Unknown company"), " · ", a.role || "Untitled role");
    const bits = [a.appliedAt ? "Applied " + fmt(a.appliedAt) : "Added " + fmt(a.createdAt)];
    const ver = hist.find(h => h.id === a.resumeId);
    if (ver) bits.push("Resume from " + fmt(ver.at));
    const sel = el("select", { "aria-label": "Status", class: "s-" + a.status }, T.STATUSES.map(s => { const o = el("option", { value: s, text: s }); if (s === a.status) o.selected = true; return o; }));
    sel.onchange = async () => { apps = T.setStatus(apps, a.id, sel.value); await save({ applications: apps }); render(); };
    const notes = el("textarea", { rows: "2", placeholder: "Notes (contact, deadline, follow-up…)", "aria-label": "Notes" });
    notes.value = a.notes || "";
    notes.onchange = async () => { a.notes = notes.value; await save({ applications: apps }); };
    const acts = el("div", { class: "acts" },
      a.score != null ? el("span", { class: "score", text: a.score + "% match" }) : null,
      sel,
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
        el("button", { class: "ghost danger", text: "Delete", onclick: async () => {
          if (!confirm(used ? "This version is linked to an application. Delete it anyway?" : "Delete this saved resume?")) return;
          hist = T.removeHistory(hist, h.id);
          apps = apps.map(a => a.resumeId === h.id ? { ...a, resumeId: null } : a);
          await save({ resumeHistory: hist, applications: apps }); render();
        } }))));
  }
}

function tab(which) {
  const apps_ = which === "apps";
  $("summary").hidden = !apps_;
  $("view-apps").hidden = !apps_; $("view-hist").hidden = apps_;
  $("tab-apps").setAttribute("aria-selected", String(apps_)); $("tab-hist").setAttribute("aria-selected", String(!apps_));
}
$("tab-apps").onclick = () => tab("apps");
$("tab-hist").onclick = () => tab("hist");

$("add-form").onsubmit = async e => {
  e.preventDefault();
  const company = $("add-company").value.trim(), role = $("add-role").value.trim(), url = safeUrl($("add-url").value.trim());
  if (!company || !role) return;
  const now = Date.now();
  apps.unshift({ id: now.toString(36) + Math.random().toString(36).slice(2, 7), company, role, url, status: "Saved", score: null, resumeId: null, notes: "", createdAt: now, updatedAt: now, appliedAt: null });
  await save({ applications: apps });
  e.target.reset(); render();
};

chrome.storage.onChanged.addListener((c, area) => { if (area === "local" && (c.applications || c.resumeHistory)) load(); });
load();
