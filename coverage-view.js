// coverage-view.js - the table that shows where each job keyword ended up. Used by the side panel and the resume viewer.
(function (root) {
  const COLS = [["summary", "Summary"], ["skills", "Skills"], ["experience", "Work"], ["projects", "Projects"]];
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const MARK = { 0: ["cov-no", "–", "not there"], 1: ["cov-was", "✓", "already there"], 2: ["cov-new", "+", "added"] };

  function table(rows) {
    const t = el("table", "cov"), head = el("tr"), body = el("tbody"), thead = el("thead");
    head.append(el("th", "", "Skill"), ...COLS.map(([, label]) => el("th", "", label)));
    head.querySelectorAll("th").forEach(th => th.setAttribute("scope", "col"));
    thead.append(head);
    for (const r of rows || []) {
      const tr = el("tr"), name = el("th", "", r.term);
      name.setAttribute("scope", "row");
      if (r.why) name.append(el("small", "", r.why));
      tr.append(name, ...COLS.map(([k, label]) => { const [cls, sign, say] = MARK[r[k]] || MARK[0], td = el("td", cls, sign); td.setAttribute("aria-label", `${label}: ${say}`); return td; }));
      body.append(tr);
    }
    t.append(thead, body);
    const box = el("div", "cov-box");
    box.append(t, el("div", "cov-key", "+ added now   ✓ already there   – not there"));
    return box;
  }
  root.AegisCoverage = { table };
})(typeof window !== "undefined" ? window : globalThis);
