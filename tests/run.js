// Plain Node test runner (no dependencies): node tests/run.js
const fs = require("fs"), path = require("path"), vm = require("vm"), assert = require("assert");
const root = path.join(__dirname, "..");
let passed = 0, failed = 0;
const queue = [];
const test = (name, fn) => queue.push([name, fn]);   // run in order at the end, so async tests are really awaited
async function runAll() {
  for (const [name, fn] of queue) {
    try { await fn(); passed++; console.log("ok   " + name); } catch (e) { failed++; console.log("FAIL " + name + "\n     " + e.message); }
  }
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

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

// ---- skills worked into experience bullets and projects
const mkResume = () => ({
  skills: [{ category: "Tools", items: "AWS, Git" }],
  experience: [{ role: "Engineer", company: "Example Corp", bullets: ["Deployed backend services on AWS for 3 teams", "Wrote unit tests for the billing module", "Built REST APIs in Node.js for orders"] }],
  projects: [{ title: "Shop", techStack: "React, Node.js, MongoDB", bullets: ["Built a storefront UI with React and Redux", "Designed MongoDB schemas for products"] }]
});
const weave = (add, mode, status = {}) => { const ai = new AIService({}), r = mkResume(); ai._weave(r, { add }, { mode, status }); return r; };
const allBullets = r => [...r.experience, ...r.projects].flatMap(e => e.bullets).join(" | ");
test("All mode joins a keyword to a technology the bullet already names", () => {
  const r = weave(["Docker"], "all"); assert.ok(/on AWS and Docker/.test(r.experience[0].bullets[0]), allBullets(r));
  assert.strictEqual(r.placements[0].term, "Docker"); assert.strictEqual(r.placements[0].where, "Example Corp");
});
test("Safe mode only works in keywords the resume already backs", () => {
  assert.ok(!/Docker/.test(allBullets(weave(["Docker"], "safe", { Docker: "quick" }))));
  assert.ok(/Docker/.test(allBullets(weave(["Docker"], "safe", { Docker: "related" }))));
  assert.ok(!/Docker/.test(allBullets(weave(["Docker"], "safe", {}))), "no status, nothing woven");
});
test("a project's tech stack grows when its stack holds the same kind of tool", () => {
  const r = weave(["Redis"], "all"); assert.ok(/Redis/.test(r.projects[0].bullets[1]), allBullets(r)); assert.ok(/MongoDB, Redis/.test(r.projects[0].techStack), r.projects[0].techStack);
});
test("a keyword with no matching work is left to Skills and Summary", () => {
  const r = weave(["Kafka"], "all"); assert.ok(!/Kafka/.test(allBullets(r))); assert.strictEqual(r.placements.length, 0);
});
test("a keyword already on the resume is not repeated", () => {
  const r = weave(["AWS"], "all"); assert.ok(!/AWS and AWS/.test(allBullets(r))); assert.strictEqual(r.placements.length, 0);
});
test("the 'using X' form is All mode only and needs the same kind of work", () => {
  const r = weave(["Jest"], "all"); assert.ok(/unit tests for the billing module using Jest/.test(r.experience[0].bullets[1]), allBullets(r));
  assert.ok(!/Jest/.test(allBullets(weave(["Jest"], "safe", { Jest: "related" }))), "Safe needs a named tool, not just the same topic");
});
test("a practice like Unit Testing is never added as 'using Unit Testing'", () => {
  const r = weave(["Unit Testing"], "all"); assert.ok(!/using Unit Testing/i.test(allBullets(r)), allBullets(r));
});
test("a rewritten bullet never wraps past one printed line", () => {
  const ai = new AIService({}), r = mkResume(); r.experience[0].bullets[0] = "Deployed backend services on AWS for the payments, orders, inventory, billing, support and reporting teams worldwide";
  ai._weave(r, { add: ["Docker"] }, { mode: "all" }); assert.strictEqual(r.experience[0].bullets[0].length < 119, true); assert.ok(!/Docker/.test(r.experience[0].bullets[0]));
});
test("one keyword per bullet and at most two bullets per job", () => {
  const ai = new AIService({}), r = mkResume();
  r.experience[0].bullets = ["Deployed services on AWS", "Ran jobs on Azure", "Managed GCP projects", "Shipped to Linux servers"];
  ai._weave(r, { add: ["Docker", "Kubernetes", "Terraform", "Jenkins"] }, { mode: "all" });
  assert.ok(r.placements.filter(p => p.where === "Example Corp").length <= 2, JSON.stringify(r.placements));
  r.experience[0].bullets.forEach(b => assert.ok(!/Docker.*Kubernetes|Kubernetes.*Terraform/.test(b), b));
});
test("tailoring with no AI key works keywords in too", () => {
  const ai = new AIService({}), r = mkResume();
  return ai.tailorResume("We need Docker on AWS and Node.js", r, "SDE", "Acme", ["Docker"], { mode: "all", status: {} }).then(out => {
    assert.ok(/AWS and Docker/.test(out.experience[0].bullets[0].replace(/\*\*/g, "")), out.experience[0].bullets[0]); assert.strictEqual(out.bulletCount, undefined);
    assert.strictEqual(out.experience[0].bullets.length, 3);
  });
});


// ---- cover letters are per job and use a small prompt
test("a cover letter is found only for the job it was written for", () => {
  let list = T.putCover([], { company: "Acme", role: "SDE", url: "https://jobs.example.com/acme/1", text: "Dear Acme", now: 1 });
  list = T.putCover(list, { company: "Globex", role: "Dev", url: "https://jobs.example.com/globex/9", text: "Dear Globex", now: 2 });
  assert.strictEqual(T.findCover(list, { company: "acme", role: "sde" }).text, "Dear Acme");
  assert.strictEqual(T.findCover(list, { url: "https://www.jobs.example.com/globex/9?utm_source=x" }).text, "Dear Globex");
  assert.strictEqual(T.findCover(list, { company: "Initech", role: "SDE", url: "https://jobs.example.com/initech/3" }), null);
});
test("regenerating replaces that job's letter, and the list stays small", () => {
  let list = T.putCover([], { company: "Acme", role: "SDE", text: "one" });
  list = T.putCover(list, { company: "Acme", role: "SDE", text: "two" });
  assert.strictEqual(list.length, 1); assert.strictEqual(list[0].text, "two");
  for (let i = 0; i < 30; i++) list = T.putCover(list, { company: "C" + i, role: "r", text: "x" });
  assert.strictEqual(list.length, 20);
});
test("the cover letter prompt is small and asks for a small reply (free-tier friendly)", async () => {
  const ai = new AIService({}); let seen = null;
  ai._callWithFallback = async (prompt, o) => { seen = { prompt, o }; return "Dear Hiring Team,\n\nHello.\n\nSincerely,\nAlex"; };
  const bullets = Array.from({ length: 8 }, (_, i) => `Did task number ${i} with Java and Docker for the team`);
  const profile = { name: "Alex", summary: "x".repeat(900), skills: [{ category: "A", items: "Java, Docker, ".repeat(80) }],
    experience: [1, 2, 3, 4].map(n => ({ role: "Eng" + n, company: "Co" + n, bullets })), projects: [1, 2, 3].map(n => ({ title: "P" + n, bullets })) };
  const out = await ai.generateCoverLetter("We need Java and Docker. ".repeat(400), profile, "SDE", "Acme");
  assert.ok(/Dear Hiring Team/.test(out)); assert.ok(seen.o.maxTokens <= 700, "reply budget"); assert.strictEqual(seen.o.json, false);
  assert.ok(seen.prompt.length < 4500, "prompt chars: " + seen.prompt.length);
  assert.ok(!/Co4/.test(seen.prompt), "at most 3 jobs"); assert.ok(!/"P3"/.test(seen.prompt), "at most 2 projects");
});


// ---- bullet quality check
const BC = require("../bullet-check.js");
test("bullets with no number, a weak start or no result are flagged; strong ones are not", () => {
  const r = BC.reviewBullets({ experience: [{ company: "Acme", bullets: [
    "Worked on the billing module", "Built a payments API that cut checkout time by 40%", "Wrote services for the orders team", "Reduced build time from 12 to 4 minutes"] }], projects: [] });
  assert.strictEqual(r.total, 4); assert.strictEqual(r.withNumber, 2);
  const ids = r.items.map(i => i.id);
  assert.ok(ids.includes("experience:0:0") && ids.includes("experience:0:2"));
  assert.ok(!ids.includes("experience:0:1") && !ids.includes("experience:0:3"));
  assert.ok(r.items[0].issues.includes("weak-start"), "weak start sorts first");
});
test("a bullet that only lacks an explicit result is left alone", () => {
  const r = BC.reviewBullets({ experience: [{ company: "Acme", bullets: ["Built 3 internal tools in React"] }] });
  assert.strictEqual(r.flagged, 0);
});
test("long bullets are flagged and deleted bullets are skipped", () => {
  const long = "Built a very detailed internal reporting platform for finance, sales, support and operations teams across 4 regions worldwide";
  const r = BC.reviewBullets({ projects: [{ title: "P", bullets: [long, "Worked on the UI"] }] }, (l, i, j) => j !== 1);
  assert.ok(r.items[0].issues.includes("long")); assert.strictEqual(r.total, 1);
});
test("AI bullet suggestions never keep an invented number, tool or claim", async () => {
  const ai = new AIService({}); const resume = { skills: [{ category: "T", items: "Java, SQL" }], experience: [{ role: "Eng", company: "Acme", bullets: ["Worked on the billing module in Java"] }] };
  const items = [{ id: "experience:0:0", text: "Worked on the billing module in Java", issues: ["weak-start"] }, { id: "experience:0:1", text: "Wrote reports for the team", issues: ["no-number"] }, { id: "experience:0:2", text: "Handled customer tickets", issues: ["weak-start"] }];
  ai._callWithFallback = async () => JSON.stringify({ items: [
    { id: "experience:0:0", improved: "Built the billing module in Java", ask: "How many invoices did it process?" },
    { id: "experience:0:1", improved: "Wrote reports that cut review time by 40%", ask: "" },
    { id: "experience:0:2", improved: "Resolved customer tickets using Kubernetes", ask: "How many tickets per week?" }] });
  const out = await ai.improveBullets(items, resume, "Java billing role");
  assert.strictEqual(out[0].improved, "Built the billing module in Java"); assert.strictEqual(out[0].ask, "How many invoices did it process?");
  assert.strictEqual(out[1].improved, "", "invented 40% rejected");
  assert.strictEqual(out[2].improved, "", "invented tool rejected"); assert.ok(out[2].ask);
});
test("the key meter reports ready, resting and rejected keys without calling any API", async () => {
  const mem = {}; globalThis.chrome = { storage: { local: { get: async k => ({ [k]: mem[k] }), set: async o => Object.assign(mem, o) } } };
  const ai = new AIService({ geminiKeys: ["AIza-aaaaaa1", "AIza-bbbbbb2"], groqKeys: ["gsk_cccccc3"] });
  await ai._setCool("AIza-aaaaaa1", 60000, "limit"); await ai._setCool("gsk_cccccc3", 600000, "invalid");
  const st = await ai.keyStatus();
  const by = Object.fromEntries(st.map(k => [k.label, k]));
  assert.strictEqual(by["Gemini key 1"].state, "limit"); assert.ok(by["Gemini key 1"].until > Date.now());
  assert.strictEqual(by["Gemini key 2"].state, "ready"); assert.strictEqual(by["Groq key 1"].state, "invalid");
  await ai._setCool("AIza-bbbbbb2", 900000, "daily"); assert.strictEqual((await ai.keyStatus()).find(k => k.label === "Gemini key 2").state, "daily");
  assert.strictEqual((await ai.keyStatus(Date.now() + 120000)).find(k => k.label === "Gemini key 1").state, "ready", "free again after the wait");
  delete globalThis.chrome;
});
test("the save-job button only appears on real job pages and respects the settings", () => {
  const src = fs.readFileSync(path.join(root, "save-button.js"), "utf8");
  assert.ok(/window !== window\.top/.test(src), "top frame only");
  assert.ok(/autofillOptions\?\.saveButton !== false/.test(src) && /saveButtonHidden/.test(src));
  assert.ok(!/fetch\(|XMLHttpRequest|sendBeacon/.test(src), "sends nothing to any server");
});


// ---- usage ledger: tokens used, limits the providers report, and fallbacks
test("rate-limit durations from Groq headers are read as seconds", () => {
  const P = AIService.parseDuration;
  assert.strictEqual(P("7.66s"), 7.66); assert.strictEqual(P("1m30s"), 90); assert.strictEqual(P("2m59.56s"), 179.56);
  assert.strictEqual(P("250ms"), 0.25); assert.strictEqual(P("1h2m"), 3720); assert.strictEqual(P(""), null); assert.strictEqual(P("soon"), null);
});
test("the real free-tier limit is learned from Google's quota error", () => {
  const body = JSON.stringify({ error: { code: 429, status: "RESOURCE_EXHAUSTED", message: "You exceeded your current quota.", details: [
    { "@type": "type.googleapis.com/google.rpc.QuotaFailure", violations: [
      { quotaMetric: "generativelanguage.googleapis.com/generate_content_free_tier_requests", quotaId: "GenerateRequestsPerDayPerProjectPerModel-FreeTier", quotaValue: "250" },
      { quotaId: "GenerateRequestsPerMinutePerProjectPerModel-FreeTier", quotaValue: "10" }] }] } });
  assert.deepStrictEqual({ ...AIService.geminiQuota(body) }, { rpd: 250, rpm: 10 });
  assert.deepStrictEqual({ ...AIService.geminiQuota(JSON.stringify({ error: { message: "Quota exceeded for metric: generate_content_free_tier_requests, limit: 50" } })) }, { rpm: 50 });
  assert.strictEqual(AIService.geminiQuota("not json"), null);
});
test("the usage day follows Pacific time", () => {
  assert.strictEqual(AIService.pacificDay(Date.UTC(2026, 11, 16, 7, 59)), "2026-12-15");   // 23:59 the day before in Los Angeles
  assert.strictEqual(AIService.pacificDay(Date.UTC(2026, 11, 16, 8, 1)), "2026-12-16");
});
test("a Gemini limit that falls back to Groq is counted, learned and shown as a switch", async () => {
  const mem = {}; globalThis.chrome = { storage: { local: { get: async k => ({ [k]: mem[k] }), set: async o => Object.assign(mem, o) } } };
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    url = String(url);
    if (/v1beta\/models\?/.test(url)) return new Response(JSON.stringify({ models: [{ name: "models/gemini-2.5-flash", supportedGenerationMethods: ["generateContent"] }] }), { status: 200 });
    if (/generativelanguage.*generateContent/.test(url)) return new Response(JSON.stringify({ error: { code: 429, message: "quota", details: [{ violations: [{ quotaId: "GenerateRequestsPerDayPerProjectPerModel-FreeTier", quotaValue: "250" }] }] } }), { status: 429 });
    if (/api\.groq\.com/.test(url)) return new Response(JSON.stringify({ choices: [{ message: { content: "{\"ok\":true}" } }], usage: { total_tokens: 321 } }),
      { status: 200, headers: { "x-ratelimit-limit-tokens": "8000", "x-ratelimit-remaining-tokens": "7200", "x-ratelimit-reset-tokens": "7.5s", "x-ratelimit-limit-requests": "1000", "x-ratelimit-remaining-requests": "990" } });
    throw new Error("unexpected " + url);
  };
  try {
    const ai = new AIService({ geminiKeys: ["AIza-test-key1"], groqKeys: ["gsk_test_key1"], preferredProvider: "gemini" });
    const out = await ai._callWithFallback("hello", { wait: false });
    await AIService._lq;
    assert.ok(/ok/.test(out));
    const l = mem.aiUsage;
    assert.ok(l.models["gemini|gemini-2.5-flash"].fail >= 1, "gemini failure counted");
    assert.strictEqual(l.models["groq|openai/gpt-oss-120b"].req, 1); assert.strictEqual(l.models["groq|openai/gpt-oss-120b"].tok, 321);
    assert.strictEqual(l.limits["gemini|gemini-2.5-flash"].rpd, 250, "limit learned from Google");
    const g = Object.values(l.groq)[0]; assert.strictEqual(g.remainTok, 7200); assert.strictEqual(g.limitTok, 8000); assert.ok(g.resetTok > Date.now()); assert.strictEqual(g.remainReq, 990);
    assert.strictEqual(l.events.length, 1);
    assert.ok(l.events[0].from.startsWith("Gemini key 1") && l.events[0].to.startsWith("Groq key 1") && l.events[0].why === "daily limit", JSON.stringify(l.events[0]));
    assert.strictEqual(l.day, AIService.pacificDay());
  } finally { globalThis.fetch = realFetch; delete globalThis.chrome; }
});
test("a call that works first time makes no fallback note, and counts tokens", async () => {
  const mem = {}; globalThis.chrome = { storage: { local: { get: async k => ({ [k]: mem[k] }), set: async o => Object.assign(mem, o) } } };
  const realFetch = globalThis.fetch;
  globalThis.fetch = async url => /v1beta\/models\?/.test(String(url)) ? new Response(JSON.stringify({ models: [{ name: "models/gemini-2.5-flash", supportedGenerationMethods: ["generateContent"] }] }), { status: 200 })
    : new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "{\"ok\":true}" }] } }], usageMetadata: { totalTokenCount: 1234 } }), { status: 200 });
  try {
    const ai = new AIService({ geminiKeys: ["AIza-test-key2"] });
    await ai._callWithFallback("hello", { wait: false }); await AIService._lq;
    const m = mem.aiUsage.models["gemini|gemini-2.5-flash"]; assert.strictEqual(m.req, 1); assert.strictEqual(m.tok, 1234); assert.strictEqual((mem.aiUsage.events || []).length, 0);
  } finally { globalThis.fetch = realFetch; delete globalThis.chrome; }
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

test("a bullet that wraps inside brackets stays one bullet", () => {
  const text = sample("Pune, India").replace("- Built things", "Built storage features (Ceph\nRBD, LINSTOR), iSCSI and NFS.\nTested them.");
  assert.strictEqual(JSON.stringify(heuristic(text).work[0].bullets), JSON.stringify(["Built storage features (Ceph RBD, LINSTOR), iSCSI and NFS.", "Tested them."]));
});

const Eng = load(["autofill-engine.js"]).AegisAutofill;
test("years with one skill is told apart from total years", () => {
  const spec = s => Eng.isSpecificYearsQuestion(s, "yearsExp");
  for (const s of ["how many years of experience do you have with java?", "years of experience in python", "years of java experience", "how many years of experience do you have working with aws"]) assert.ok(spec(s), s);
  for (const s of ["total years of experience", "how many years of experience do you have?", "years of professional experience", "how many years of experience do you have in this field"]) assert.ok(!spec(s), s);
});

// ---- backup file
const B = require("../backup.js");
const store = { autofillProfile: { personal: { firstName: "Alex", lastName: "Sample" }, documents: { resume: { name: "a.pdf" }, coverLetter: { name: "c.pdf" } }, work: [{ description: "JavaScript: built a UI\nData: cleaned logs" }] },
  applications: [{ id: "1", company: "Acme" }], answerBank: [{ id: "x", q: "Relocate?", a: "Yes" }], aiConfig: { geminiKeys: ["AIza-secret"] }, keyCooldown: { "AIza-secret": 1 }, aiUsage: { x: 1 } };
const pdf = { id: "resume", name: "a.pdf", type: "application/pdf", size: 3, dataUrl: "data:application/pdf;base64,AAAA" };
test("a backup never holds API keys or key state", () => { const s = JSON.stringify(B.build(store, [pdf])); assert.ok(!/secret|aiConfig|keyCooldown|aiUsage/.test(s)); });
test("a backup reads back the same data and files", () => {
  const r = B.parse(JSON.stringify(B.build(store, [pdf], { version: "2.5.0" })));
  assert.deepStrictEqual(r.data.applications, store.applications); assert.deepStrictEqual(r.data.answerBank, store.answerBank);
  assert.strictEqual(r.data.autofillProfile.work[0].description, store.autofillProfile.work[0].description);   // text like "JavaScript: ..." survives
  assert.strictEqual(r.docs.length, 1); assert.strictEqual(r.docs[0].dataUrl, pdf.dataUrl);
  assert.strictEqual(r.data.autofillProfile.documents.coverLetter, null, "a file that is not in the backup is not named");
});
test("wrong, newer and tampered backup files are refused or cleaned", () => {
  assert.throws(() => B.parse("hello"), /not valid JSON/); assert.throws(() => B.parse('{"a":1}'), /not a backup/);
  const f = B.build(store); assert.throws(() => B.parse(JSON.stringify({ ...f, format: 2 })), /newer version/);
  const bad = JSON.parse(JSON.stringify(f)); bad.data.aiConfig = { geminiKeys: ["evil"] }; bad.data.applications = "oops"; bad.docs = [{ id: "resume", dataUrl: "data:text/html;base64,AAAA" }, { id: "other", dataUrl: pdf.dataUrl }];
  const r = B.parse(JSON.stringify(bad)); assert.ok(!("aiConfig" in r.data)); assert.ok(!("applications" in r.data)); assert.strictEqual(r.docs.length, 0);
});
test("every stored key is either backed up or left out on purpose", () => {
  const leftOut = ["aiConfig", "keyCooldown", "keyCooldownWhy", "aiUsage", "scanCache", "answerCache", "coverLetterMeta"];
  const used = new Set();
  for (const f of jsFiles) for (const m of fs.readFileSync(path.join(root, f), "utf8").matchAll(/storage\.local\.get\((\[[^\]]*\]|"[^"]*")/g)) for (const k of m[1].matchAll(/"([^"]+)"/g)) used.add(k[1]);
  const missing = [...used].filter(k => !B.KEYS.includes(k) && !leftOut.includes(k)); assert.deepStrictEqual(missing, []);
});

// ---- saved answers
const A = require("../answer-bank.js");
test("the same question worded slightly differently finds the saved answer", () => {
  const b = A.put([], { q: "Are you willing to relocate?", a: "Yes" });
  assert.strictEqual(A.find(b, "Would you be willing to relocate? *", "Acme").answer, "Yes");
});
test("questions that differ in one key word never share an answer", () => {
  for (const [x, y] of [["How many years of experience do you have with Java?", "How many years of experience do you have with Python?"], ["How many years of experience do you have with Java?", "How many years of experience do you have with JavaScript?"],
    ["Are you willing to relocate to Pune?", "Are you willing to relocate to Mumbai?"], ["Can you work night shifts?", "Can you work day shifts?"], ["Do you need relocation help?", "Do you not need relocation help?"]])
    assert.ok(!A.find(A.put([], { q: x, a: "5" }), y, "Acme")?.answer, x + " / " + y);
});
test("an answer about one company is never filled for another", () => {
  const a = "I like the payments work at Acme because it is close to what I have built before, and the team ships often.";
  const scope = A.scopeFor("Why do you want to work here?", a, "Acme Inc"); assert.strictEqual(scope, "Acme Inc");
  const b = A.put([], { q: "Why do you want to work here?", a, company: scope });
  assert.strictEqual(A.find(b, "Why do you want to work here?", "Acme").answer, a);
  const other = A.find(b, "Why do you want to work here?", "Beta"); assert.ok(!other.answer); assert.strictEqual(other.hint.company, "Acme Inc");
  assert.ok(!A.find(b, "Why do you want to work here?", "")?.answer);
});
test("a job site name is not treated as the employer", () => {
  assert.strictEqual(A.sameCompany("Greenhouse", "greenhouse"), false);
  const b = A.put([], { q: "Why do you want to join us?", a: "Because ...", company: A.scopeFor("Why do you want to join us?", "Because ...", "Target Employer") });
  assert.ok(!A.find(b, "Why do you want to join us?", "Target Employer")?.answer);
});
test("saving again corrects the answer instead of adding a copy", () => {
  let b = A.put([], { q: "Are you willing to relocate?", a: "Yes" }); b = A.put(b, { q: "Are you willing to relocate", a: "No" });
  assert.strictEqual(b.length, 1); assert.strictEqual(b[0].a, "No");
  assert.strictEqual(A.put(b, { q: "", a: "x" }).length, 1); assert.strictEqual(A.remove(b, b[0].id).length, 0);
});

test("blank questions wait for an answer, once each", () => {
  const items = [{ q: "Are you willing to relocate?", options: ["Yes", "No"] }];
  let p = A.addPending([], [], items, { company: "Acme", host: "a.com" });
  p = A.addPending(p, [], items, { company: "Beta", host: "b.com" });
  assert.strictEqual(p.length, 1); assert.strictEqual(p[0].company, ""); assert.deepStrictEqual(p[0].options, ["Yes", "No"]);
  const bank = A.put([], { q: p[0].q, a: "Yes" });
  assert.strictEqual(A.openPending(p, bank).length, 0); assert.strictEqual(A.addPending(p, bank, items, { company: "Acme" }).length, 0);
});
test("a question about one employer waits separately for each employer", () => {
  const items = [{ q: "Why do you want to work here?" }];
  let p = A.addPending([], [], items, { company: "Acme" });
  p = A.addPending(p, [], items, { company: "Beta" });
  assert.deepStrictEqual(p.map(x => x.company), ["Beta", "Acme"]);
  assert.strictEqual(A.addPending([], [], items, { company: "Target Employer" }).length, 0, "unknown employer: nothing to reuse");
});

// ---- job fit
const Fit = require("../job-fit.js");
const fit = (jd, kind, o = {}) => Fit.check(jd, { totalYears: 2, profile: { eeo: { sponsorship: "Yes" }, preferences: { noticePeriod: "60 days", workMode: "Remote" } }, ...o }).find(x => x.kind === kind);
test("required years are compared with the work history", () => {
  assert.strictEqual(fit("You need 5+ years of experience in backend work.", "years").level, "warn");
  assert.strictEqual(fit("Minimum of two years of experience.", "years").level, "ok");
  assert.ok(/3-5/.test(fit("3-5 yrs experience with Java. 8+ years of experience preferred.", "years").text));
  assert.ok(/3\+/.test(fit("Bachelor's with 5 years of experience or Master's with 3 years of experience.", "years").text));
  assert.ok(!/adds up/.test(fit("5+ years of experience", "years", { totalYears: null }).text));
});
test("a company's own age is not a requirement", () => {
  assert.strictEqual(fit("We have 20 years of experience in banking.", "years"), undefined); assert.strictEqual(fit("A 10 year old company.", "years"), undefined);
});
test("visa rules are read, equal-opportunity text is not", () => {
  assert.strictEqual(fit("We are unable to provide visa sponsorship.", "visa").level, "warn"); assert.strictEqual(fit("Visa sponsorship is available.", "visa").level, "ok");
  assert.strictEqual(fit("All applicants considered without regard to citizenship.", "citizen"), undefined); assert.ok(fit("US citizens only.", "citizen"));
});
test("work mode and notice period are compared with preferences", () => {
  assert.strictEqual(fit("Hybrid, 3 days a week in Pune.", "mode").level, "warn"); assert.strictEqual(fit("This is a fully remote position.", "mode").level, "ok");
  assert.strictEqual(fit("Build hybrid cloud platforms with remote teams.", "mode"), undefined); assert.strictEqual(fit("On-site gym and great food.", "mode"), undefined);
  assert.strictEqual(fit("Immediate joiners only.", "notice").level, "warn"); assert.strictEqual(Fit.days("2 months"), 60); assert.strictEqual(Fit.days("Immediate"), 0);
});
test("glued paragraphs do not turn a must into a preference", () => {
  const y = fit("You need 5+ years of experience in Java.Hybrid role in Pune.Immediate joiners preferred.", "years");
  assert.ok(!/preferred/.test(y.text) && y.level === "warn", y.text); assert.ok(!/Hybrid/.test(y.quote));
});
test("every finding quotes the job text", () => { const jd = "Must have 5+ years of experience.\nHybrid role in Pune."; for (const f of Fit.check(jd, {})) assert.ok(jd.includes(f.quote) && f.quote); });

runAll();
