// save-button.js - a small "Save job" button on job pages, so a job can go to the tracker without opening the side panel.
// Top frame only. Everything stays on this device: it reads the page text locally and sends nothing anywhere.
(function () {
  if (window !== window.top || window.__aegisSaveBtn) return;
  window.__aegisSaveBtn = true;
  const T = self.AegisTracker;
  if (!T || !chrome?.storage?.local) return;

  const JOB_PATH = /job|career|position|opening|vacanc|posting|requisition|opportunit/i;
  const JOB_HOST = /greenhouse|lever\.co|ashbyhq|workday|smartrecruiters|workable|icims|jobvite|linkedin\.com\/jobs|indeed\.|naukri|wellfound|internshala|instahyre|glassdoor|amazon\.jobs|careers?\./i;
  const JOB_WORDS = /responsibilit|qualification|requirement|what you(?:'|\u2019)ll|about the role|job description|apply now/i;

  // A real job post has structured data, or a job-like address plus the usual sections and enough text.
  function looksLikeJob() {
    if (window.__aegisJsonLd && window.__aegisJsonLd()) return true;
    if (!JOB_PATH.test(location.pathname + location.search) && !JOB_HOST.test(location.hostname + location.pathname)) return false;
    const t = document.body?.innerText || "";
    return t.length > 600 && JOB_WORDS.test(t.slice(0, 30000));
  }

  const CSS = `:host{all:initial}
  .bar{position:fixed;right:16px;bottom:16px;z-index:2147483646;display:flex;align-items:center;gap:2px;font:600 13px/1 -apple-system,"Segoe UI",Roboto,sans-serif;background:#16181a;color:#fff;border-radius:999px;box-shadow:0 4px 16px rgba(0,0,0,.28);padding:4px}
  button{all:unset;cursor:pointer;color:inherit;border-radius:999px;padding:8px 12px}
  .pill:hover{background:#2c3033} .pill[data-state=done]{color:#7ee0b4}
  .x{padding:8px 10px;opacity:.6} .x:hover{opacity:1}
  .toast{position:fixed;right:16px;bottom:60px;z-index:2147483646;font:500 12px/1.4 -apple-system,"Segoe UI",Roboto,sans-serif;background:#fff;color:#16181a;border:1px solid #e8e8e4;border-radius:10px;padding:8px 12px;box-shadow:0 4px 16px rgba(0,0,0,.18);max-width:260px}`;

  let host = null, pill = null, toastTimer = 0, lastHref = "";
  const day = t => new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short" });

  async function settings() {
    const s = await chrome.storage.local.get(["autofillOptions", "saveButtonHidden", "applications"]);
    return { enabled: s.autofillOptions?.saveButton !== false, hidden: (s.saveButtonHidden || []).includes(location.hostname), apps: s.applications || [] };
  }
  const jobNow = () => { const d = window.__aegisExtractJob ? window.__aegisExtractJob(true) : {}; return { company: d.company || "", role: d.role || document.title || "", url: location.href }; };

  const jobText = () => String((window.__aegisExtractJob ? window.__aegisExtractJob(true) : {}).jobText || "").slice(0, 20000);

  function unmount() { host?.remove(); host = pill = null; }

  function say(root, text) {
    root.querySelector(".toast")?.remove();
    clearTimeout(toastTimer);
    const t = document.createElement("div"); t.className = "toast"; t.setAttribute("role", "status"); t.textContent = text;
    root.append(t); toastTimer = setTimeout(() => t.remove(), 3500);
  }

  function paint(apps) {
    if (!pill) return;
    const found = T.findByJob(apps, jobNow());
    pill.dataset.state = found ? "done" : "";
    pill.textContent = found ? "\u2713 In tracker" : "Save job";
    pill.title = found ? `Already in your tracker (${found.status})` : "Add this job to your application tracker";
  }

  async function mount() {
    const st = await settings();
    if (!st.enabled || st.hidden || !looksLikeJob()) { unmount(); return; }
    if (host) { paint(st.apps); return; }
    host = document.createElement("div"); host.id = "aegis-save-job";
    const root = host.attachShadow({ mode: "open" });
    try { const sheet = new CSSStyleSheet(); sheet.replaceSync(CSS); root.adoptedStyleSheets = [sheet]; }   // not blocked by a page's CSP
    catch (e) { const style = document.createElement("style"); style.textContent = CSS; root.append(style); }
    const bar = document.createElement("div"); bar.className = "bar";
    pill = document.createElement("button"); pill.className = "pill"; pill.type = "button";
    const x = document.createElement("button"); x.className = "x"; x.type = "button"; x.textContent = "\u00d7"; x.title = "Hide this button on this site"; x.setAttribute("aria-label", "Hide this button on this site");
    bar.append(pill, x); root.append(bar);
    document.documentElement.append(host);
    paint(st.apps);

    pill.onclick = async () => {
      const res = await chrome.runtime.sendMessage({ action: "APPLY_JOB", status: "Saved", job: jobNow(), jobText: jobText() }).catch(() => null);
      if (!res?.success) { say(root, res?.error || "Could not save. Open the side panel and try again."); return; }
      const a = res.app;
      say(root, res.existed
        ? (a.status === "Saved" ? `Already in your tracker (saved ${day(a.createdAt)}).` : `Already in your tracker: ${a.status}${a.appliedAt ? " on " + day(a.appliedAt) : ""}.`)
        : "Saved to your tracker.");
      paint((await settings()).apps);
    };
    x.onclick = async () => {
      const { saveButtonHidden = [] } = await chrome.storage.local.get("saveButtonHidden");
      await chrome.storage.local.set({ saveButtonHidden: [...new Set([...saveButtonHidden, location.hostname])] });
      unmount();
    };
  }

  const check = () => { if (document.visibilityState === "visible") mount().catch(() => {}); };
  setTimeout(check, 1500);
  setInterval(() => { if (location.href !== lastHref) { lastHref = location.href; unmount(); setTimeout(check, 900); } }, 1500);   // single-page sites change address without reloading
  chrome.storage.onChanged.addListener((c, area) => { if (area === "local" && (c.applications || c.autofillOptions || c.saveButtonHidden)) check(); });
})();
