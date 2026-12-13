// Plain Node test runner (no dependencies): node tests/run.js
const fs = require("fs"), path = require("path"), vm = require("vm"), assert = require("assert");
const root = path.join(__dirname, "..");
let passed = 0, failed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log("ok   " + name); } catch (e) { failed++; console.log("FAIL " + name + "\n     " + e.message); } };

// ---- every JS file must parse
const jsFiles = fs.readdirSync(root).filter(f => f.endsWith(".js"));
for (const f of jsFiles) test("syntax " + f, () => new vm.Script(fs.readFileSync(path.join(root, f), "utf8"), { filename: f }));
test("manifest.json is valid and v3", () => { const m = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8")); assert.strictEqual(m.manifest_version, 3); assert.ok(m.version); });
test("every file the HTML pages load exists", () => {
  for (const f of fs.readdirSync(root).filter(x => x.endsWith(".html"))) {
    const html = fs.readFileSync(path.join(root, f), "utf8");
    for (const m of html.matchAll(/(?:src|href)="([^"#:]+\.(?:js|css))"/g)) assert.ok(fs.existsSync(path.join(root, m[1])), `${f} -> ${m[1]} missing`);
  }
});
test("no password is stored or filled", () => assert.ok(!/portalPassword|savePassword/.test(fs.readFileSync(path.join(root, "autofill-engine.js"), "utf8"))));

// ---- load browser modules into a sandbox
function load(files, extra = {}) {
  const ctx = { console, URL, ...extra }; ctx.globalThis = ctx; ctx.self = ctx; ctx.window = ctx; vm.createContext(ctx);
  for (const f of files) vm.runInContext(fs.readFileSync(path.join(root, f), "utf8"), ctx, { filename: f });
  return ctx;
}

// ---- tracker + history
const T = require("../tracker-store.js");
test("tailoring creates one application and one history version", () => {
  const r = T.recordTailored({}, { company: "Acme", role: "SDE", url: "https://x.test/1", score: 80, data: { a: 1 }, now: 1000 });
  assert.strictEqual(r.applications.length, 1); assert.strictEqual(r.resumeHistory.length, 1);
  assert.strictEqual(r.applications[0].status, "Saved"); assert.strictEqual(r.applications[0].resumeId, r.historyId);
});
test("re-tailoring the same job keeps status and notes, adds a version", () => {
  let st = T.recordTailored({}, { company: "Acme", role: "SDE", score: 70, data: {}, now: 1 });
  st.applications = T.setStatus(st.applications, st.applications[0].id, "Applied", 2); st.applications[0].notes = "call Mon";
  const r = T.recordTailored(st, { company: " acme ", role: "sde", score: 90, data: {}, now: 3 });
  assert.strictEqual(r.applications.length, 1); assert.strictEqual(r.applications[0].status, "Applied");
  assert.strictEqual(r.applications[0].notes, "call Mon"); assert.strictEqual(r.applications[0].score, 90);
  assert.strictEqual(r.resumeHistory.length, 2); assert.strictEqual(r.applications[0].resumeId, r.historyId);
});
test("different jobs make separate rows", () => {
  let st = T.recordTailored({}, { company: "A", role: "x", data: {} });
  st = T.recordTailored(st, { company: "B", role: "x", data: {} });
  assert.strictEqual(st.applications.length, 2);
});
test("applied date is set once and cleared on Saved", () => {
  let a = T.recordTailored({}, { company: "A", role: "x", data: {} }).applications;
  a = T.setStatus(a, a[0].id, "Applied", 100); assert.strictEqual(a[0].appliedAt, 100);
  a = T.setStatus(a, a[0].id, "Interview", 200); assert.strictEqual(a[0].appliedAt, 100);
  a = T.setStatus(a, a[0].id, "Saved", 300); assert.strictEqual(a[0].appliedAt, null);
  assert.strictEqual(T.setStatus(a, a[0].id, "Bogus", 400)[0].status, "Saved");
});
test("old versions of one job are trimmed, the one an application uses is kept", () => {
  let st = {};
  for (let i = 0; i < 40; i++) st = T.recordTailored(st, { company: "Same", role: "job", data: { i } });
  assert.ok(st.resumeHistory.length <= T.MAX_HISTORY, String(st.resumeHistory.length));
  assert.ok(st.resumeHistory.some(h => h.id === st.applications[0].resumeId));
});
test("history never grows past the hard limit and rows are unlinked cleanly", () => {
  let st = {};
  for (let i = 0; i < T.HARD_LIMIT + 20; i++) st = T.recordTailored(st, { company: "J" + i, role: "r", data: {} });
  assert.strictEqual(st.resumeHistory.length, T.HARD_LIMIT);
  const ids = new Set(st.resumeHistory.map(h => h.id));
  assert.ok(st.applications.every(a => a.resumeId === null || ids.has(a.resumeId)));
});
test("removing an application leaves its resume version", () => {
  const st = T.recordTailored({}, { company: "A", role: "x", data: {} });
  assert.strictEqual(T.removeApplication(st.applications, st.applications[0].id).length, 0);
  assert.strictEqual(st.resumeHistory.length, 1);
});


// ---- follow-up, duplicates, mark applied, stats, CSV, base resumes
const DAY = 864e5, NOW = new Date(2026, 11, 16, 12, 0, 0).getTime();   // a Wednesday
const row = (o = {}) => ({ id: "x", company: "Acme", role: "SDE", url: "", status: "Saved", score: null, resumeId: null, notes: "", createdAt: NOW, updatedAt: NOW, appliedAt: null, followUpAt: null, ...o });
test("Applied suggests a follow-up in 7 days; Saved clears it; an edited date is kept", () => {
  let a = T.setStatus([row()], "x", "Applied", NOW);
  assert.strictEqual(a[0].followUpAt, NOW + 7 * DAY);
  a = T.setFollowUp(a, "x", NOW + 2 * DAY); a = T.setStatus(a, "x", "Interview", NOW); assert.strictEqual(a[0].followUpAt, NOW + 2 * DAY);
  assert.strictEqual(T.setStatus(a, "x", "Saved", NOW)[0].followUpAt, null);
});
test("follow-up is due only for Applied jobs on or after the date", () => {
  assert.ok(T.followUpDue(row({ status: "Applied", followUpAt: NOW - DAY }), NOW));
  assert.ok(T.followUpDue(row({ status: "Applied", followUpAt: NOW + 3600e3 }), NOW), "later today counts");
  assert.ok(!T.followUpDue(row({ status: "Applied", followUpAt: NOW + 2 * DAY }), NOW));
  assert.ok(!T.followUpDue(row({ status: "Interview", followUpAt: NOW - DAY }), NOW));
  assert.ok(!T.followUpDue(row({ status: "Applied", followUpAt: null }), NOW));
  assert.strictEqual(T.dueCount([row({ status: "Applied", followUpAt: NOW - DAY }), row({ id: "y", status: "Applied", followUpAt: NOW - 2 * DAY }), row({ id: "z" })], NOW), 2);
});
test("the same job is found by address (ignoring www, slash, tracking) or by company and title", () => {
  const apps = [row({ url: "https://jobs.example.com/careers/123" })];
  assert.ok(T.findByJob(apps, { url: "https://www.jobs.example.com/careers/123/?utm_source=x" }));
  assert.ok(T.findByJob(apps, { company: " acme ", role: "sde", url: "" }));
  assert.ok(!T.findByJob(apps, { url: "https://jobs.example.com/careers/999" }));
  assert.ok(!T.findByJob(apps, { company: "Acme", role: "Other", url: "" }));
  assert.ok(!T.findByJob([row({ url: "https://example.com" })], { url: "https://example.com" }), "a bare home page is not a job");
  assert.ok(!T.findByJob([row({ company: "", role: "" })], { company: "", role: "" }));
});
test("Mark as applied creates a row once and never creates a duplicate", () => {
  let r = T.applyToJob({}, { company: "Acme", role: "SDE", url: "https://jobs.example.com/1" }, "Applied", NOW);
  assert.strictEqual(r.applications.length, 1); assert.strictEqual(r.app.status, "Applied"); assert.strictEqual(r.app.appliedAt, NOW); assert.strictEqual(r.app.followUpAt, NOW + 7 * DAY);
  r = T.applyToJob({ applications: r.applications }, { company: "Acme", role: "SDE", url: "" }, "Applied", NOW + DAY);
  assert.strictEqual(r.applications.length, 1); assert.ok(r.existed); assert.strictEqual(r.app.appliedAt, NOW);
});
test("Mark as applied moves Saved forward but never resets Interview or Offer", () => {
  const saved = T.applyToJob({ applications: [row()] }, { company: "Acme", role: "SDE" }, "Applied", NOW);
  assert.strictEqual(saved.app.status, "Applied");
  const iv = T.applyToJob({ applications: [row({ status: "Interview", appliedAt: 5 })] }, { company: "Acme", role: "SDE" }, "Applied", NOW);
  assert.strictEqual(iv.app.status, "Interview");
});
test("Save job adds a Saved row without a resume, and needs some job details", () => {
  const r = T.applyToJob({}, { company: "Globex", role: "Dev", url: "javascript:alert(1)" }, "Saved", NOW);
  assert.strictEqual(r.app.status, "Saved"); assert.strictEqual(r.app.resumeId, null); assert.strictEqual(r.app.url, "");
  assert.ok(T.applyToJob({}, { company: "", role: "", url: "" }, "Saved", NOW).error);
});
test("stats count applications per week, interviews and response rate", () => {
  const apps = [
    row({ id: "1", status: "Applied", appliedAt: NOW }), row({ id: "2", status: "Interview", appliedAt: NOW - DAY }),
    row({ id: "3", status: "Offer", appliedAt: NOW - 8 * DAY }), row({ id: "4", status: "Rejected", appliedAt: NOW - 20 * DAY }), row({ id: "5" })
  ];
  const s = T.stats(apps, NOW);
  assert.strictEqual(s.total, 5); assert.strictEqual(s.applied, 4); assert.strictEqual(s.appliedThisWeek, 2);
  assert.strictEqual(s.interviews, 2); assert.strictEqual(s.offers, 1); assert.strictEqual(s.rejected, 1); assert.strictEqual(s.responseRate, 50);
  assert.strictEqual(s.series.length, 8); assert.strictEqual(s.series[7].count, 2); assert.strictEqual(s.series.reduce((n, w) => n + w.count, 0), 4);
  assert.strictEqual(T.stats([], NOW).responseRate, null);
});
test("CSV has a header, escapes commas and quotes, and defuses formulas", () => {
  const csv = T.toCsv([row({ company: 'Acme, "Inc"', role: "=HYPERLINK(1)", notes: "line1\nline2", status: "Applied", appliedAt: NOW, followUpAt: NOW + 7 * DAY, score: 88, url: "https://x.test/1" })]);
  const lines = csv.replace("\ufeff", "").trim().split("\r\n");
  assert.ok(csv.startsWith("\ufeff")); assert.strictEqual(lines[0], "Company,Job title,Status,Applied on,Follow up on,Match %,Job link,Notes,Added on");
  assert.strictEqual(lines[1], `"Acme, ""Inc""",'=HYPERLINK(1),Applied,2026-12-16,2026-12-23,88,https://x.test/1,line1 line2,2026-12-16`);
  assert.strictEqual(lines.length, 2);
});
test("a base resume is a clean copy and keeps its own name", () => {
  const src = { name: "Alex", skills: [{ category: "L", items: "Java" }], atsBefore: 40, atsAfter: 90, addedKeywords: ["Kafka"], atsSkipped: [] };
  const b = T.makeBase("  Backend  ", src);
  assert.strictEqual(b.name, "Backend"); assert.ok(!("atsAfter" in b.data) && !("addedKeywords" in b.data)); assert.strictEqual(b.data.name, "Alex");
  b.data.skills[0].items = "changed"; assert.strictEqual(src.skills[0].items, "Java", "must be a copy");
  assert.strictEqual(T.makeBase("", src).name, "Base resume");
  assert.strictEqual(T.removeBase([b], b.id).length, 0);
});
test("re-tailoring remembers which base resume was used", () => {
  const r = T.recordTailored({}, { company: "A", role: "x", data: {}, baseId: "b1" });
  assert.strictEqual(r.resumeHistory[0].baseId, "b1");
});

// ---- small bug fixes
const D = load(["profile-defaults.js", "autofill-data.js"]).AegisAutofillData;
test("LeetCode link is labelled LeetCode, not Portfolio", () => {
  const p = D.normalize(null); p.personal.firstName = "A"; p.personal.portfolio = "https://leetcode.com/u/alex";
  assert.strictEqual(D.toResumeProfile(p).contact.links.map(l => l.label).join(), "LeetCode");
  p.personal.portfolio = "https://alex.example.com"; assert.strictEqual(D.toResumeProfile(p).contact.links[0].label, "Portfolio");
});
const { AIService } = require("../ai-service.js");
test("Safe mode does not add a near-duplicate skill", () => {
  const ai = new AIService({});
  const out = { skills: [{ category: "Core", items: "Java, Integration Testing" }] };
  ai._addKeywords(out, { add: ["Test Automation", "Kafka"] });
  const all = out.skills.map(l => l.items).join(", ");
  assert.ok(!/Test Automation/.test(all), all); assert.ok(/Kafka/.test(all), all);
});
test("a different kind of testing is still added", () => {
  const ai = new AIService({});
  const out = { skills: [{ category: "Core", items: "Java, Unit Testing" }] };
  ai._addKeywords(out, { add: ["Integration Testing"] });
  assert.ok(/Integration Testing/.test(out.skills.map(l => l.items).join(", ")));
});
const imp = load(["profile-defaults.js", "autofill-data.js", "resume-import.js"], { chrome: {} });
const heuristic = vm.runInContext("ResumeImport._heuristic", imp);
const sample = c => `Alex Sample\n${c} | alex@example.com | +91 98765 43210\nEXPERIENCE\nEngineer Jan. 2022 -- Present\nExample Corp, Pune\n- Built things\nEDUCATION\nExample University\nB.Tech in CS Aug. 2018 -- May 2022\nSKILLS\nLanguages: Java`;
test("city, state and country are read from the contact line", () => {
  const p = heuristic(sample("Pune, Maharashtra, India")).personal;
  assert.strictEqual(p.city, "Pune"); assert.strictEqual(p.state, "Maharashtra"); assert.strictEqual(p.country, "India");
});
test("City, Country form works", () => {
  const p = heuristic(sample("Bangalore, India")).personal; assert.strictEqual(p.city, "Bangalore"); assert.strictEqual(p.country, "India");
});
test("no location in the header leaves city empty", () => assert.strictEqual(heuristic(sample("github.com/alexsample")).personal.city, ""));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
