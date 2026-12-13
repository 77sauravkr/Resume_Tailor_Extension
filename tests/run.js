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
