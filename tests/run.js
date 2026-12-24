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

// ---- skills written into experience and projects: only where the user said they used them
const S = require("../skill-uses.js");
const { isTool, techSpans } = require("../ai-service.js");
const mkResume = () => ({
  name: "Alex Sample", summary: "Engineer at Example Corp building web services.",
  skills: [{ category: "Tools", items: "AWS, Git" }],
  experience: [{ role: "Engineer", company: "Example Corp", bullets: ["Deployed backend services on AWS for 3 teams", "Wrote unit tests for the billing module", "Built REST APIs in Spring Boot for orders"] },
    { role: "Intern", company: "Demo Labs", bullets: ["Developed React.js pages for the admin dashboard", "Fixed production issues in the reports screen"] }],
  projects: [{ title: "Shop", techStack: "React, Node.js, MongoDB", bullets: ["Built a storefront UI with React and Redux", "Stored messages in MongoDB and added search"] }]
});
const usedAt = (...pairs) => { const P = S.places(mkResume()); return pairs.reduce((u, [term, label]) => S.togglePlace(u, term, P.find(p => p.label === label)), {}); };
const tailor = (add, uses = {}, opts = {}) => new AIService({}).tailorResume(opts.jd || add.join(", ") + ", AWS", opts.resume || mkResume(), "SDE", "Acme", add, { uses, ...opts });
const plainOf = e => e.bullets.map(b => b.replace(/\*\*/g, "")), allBullets = r => [...r.experience, ...r.projects].flatMap(plainOf).join(" | ");
const jobOf = (r, c) => r.experience.find(e => e.company === c);

test("a tool goes into the job where it was used, next to a tool of the same kind", async () => {
  const r = await tailor(["Docker"], usedAt(["Docker", "Example Corp"]));
  assert.ok(plainOf(jobOf(r, "Example Corp")).includes("Deployed backend services on AWS and Docker for 3 teams"), allBullets(r));
  assert.strictEqual(JSON.stringify(r.placements), JSON.stringify([{ term: "Docker", kind: "experience", where: "Example Corp" }]));
});
test("a tool the user did not confirm never reaches a job or project, in any mode", async () => {
  for (const mode of ["safe", "all"]) {
    const r = await tailor(["Docker", "Kafka", "Redis"], {}, { mode, status: { Docker: "related" } });
    assert.strictEqual(r.placements.length, 0); assert.ok(!/Docker|Kafka|Redis/.test(allBullets(r) + r.projects[0].techStack), allBullets(r));
    assert.ok(/Docker/.test(r.skills.map(l => l.items).join()));
  }
});
test("a skill that was only learned stays in Skills and Summary", async () => {
  const r = await tailor(["Docker"], S.toggleLearned({}, "Docker"));
  assert.strictEqual(r.placements.length, 0); assert.ok(/familiar with Docker/i.test(r.summary), r.summary);
  assert.ok(/only learned/.test(r.coverage.find(c => c.term === "Docker").why));
});
test("whole names stay whole: no 'Spring and GraphQL Boot', no 'React and TypeScript.js'", async () => {
  const r = await tailor(["GraphQL", "TypeScript"], usedAt(["GraphQL", "Example Corp"], ["TypeScript", "Demo Labs"]));
  assert.ok(plainOf(jobOf(r, "Example Corp")).includes("Built REST APIs in Spring Boot and GraphQL for orders"), allBullets(r));
  assert.ok(plainOf(jobOf(r, "Demo Labs")).includes("Developed React.js and TypeScript pages for the admin dashboard"), allBullets(r));
});
test("a second action keeps its own place: 'MongoDB and Redis, and added search'", async () => {
  const r = await tailor(["Redis"], usedAt(["Redis", "Shop"]));
  assert.ok(plainOf(r.projects[0]).includes("Stored messages in MongoDB and Redis, and added search"), allBullets(r));
  assert.ok(/Redis/.test(r.projects[0].techStack), r.projects[0].techStack);
});
test("inside a list the tool joins the list", async () => {
  const r = await tailor(["TypeScript"], usedAt(["TypeScript", "Shop"]));
  assert.ok(plainOf(r.projects[0]).includes("Built a storefront UI with React, TypeScript and Redux"), allBullets(r));
});
test("a measured result or a migration is never credited to another tool", async () => {
  const resume = mkResume(); resume.experience[0].bullets = ["Cut MySQL query time by 40% for reports", "Migrated the orders database from MySQL to MongoDB"];
  const r = await tailor(["PostgreSQL"], usedAt(["PostgreSQL", "Example Corp"]), { resume });
  assert.ok(!/PostgreSQL/.test(allBullets(r)), allBullets(r)); assert.ok(/states a result/.test(r.coverage.find(c => c.term === "PostgreSQL").why));
});
test("a practice is written where a bullet already describes it", async () => {
  const r = await tailor(["Debugging"]);
  assert.ok(plainOf(jobOf(r, "Demo Labs")).includes("Debugged and fixed production issues in the reports screen"), allBullets(r));
  assert.ok(!/Agile/.test(allBullets(await tailor(["Agile"]))), "Agile needs the user's word");
  assert.ok(/in an Agile team/.test(allBullets(await tailor(["Agile"], usedAt(["Agile", "Demo Labs"])))));
});
test("a rewritten bullet never wraps past one printed line, and the reason is given", async () => {
  const resume = mkResume(); resume.experience[0].bullets = ["Deployed backend services on AWS for the payments, orders, inventory, billing, support and reporting teams worldwide"];
  const r = await tailor(["Docker"], usedAt(["Docker", "Example Corp"]), { resume });
  assert.ok(!/Docker/.test(allBullets(r))); assert.ok(/already full/.test(r.coverage.find(c => c.term === "Docker").why));
});
test("one new skill per bullet, at most three per job, and numbers never change", async () => {
  const resume = mkResume(); resume.experience[0].bullets = ["Deployed services on AWS", "Ran jobs on Azure", "Managed GCP projects", "Shipped releases to Linux servers", "Served 12 teams"];
  const add = ["Docker", "Kubernetes", "Terraform", "Jenkins"], r = await tailor(add, usedAt(...add.map(t => [t, "Example Corp"])), { resume });
  const b = plainOf(jobOf(r, "Example Corp")); assert.ok(r.placements.length === 3, JSON.stringify(r.placements));
  b.forEach(x => assert.ok(add.filter(t => x.includes(t)).length <= 1, x)); assert.ok(b.includes("Served 12 teams"));
});
test("coverage says where each skill went and why not", async () => {
  const r = await tailor(["Docker", "Kafka"], usedAt(["Docker", "Example Corp"]), { terms: ["AWS", "Docker", "Kafka", "Terraform"], status: { Terraform: "missing" } });
  const c = Object.fromEntries(r.coverage.map(x => [x.term, x]));
  assert.strictEqual(c.AWS.experience, 1); assert.strictEqual(c.Docker.experience, 2); assert.strictEqual(c.Docker.skills, 2); assert.strictEqual(c.Docker.why, "");
  assert.ok(/Not confirmed/.test(c.Kafka.why)); assert.ok(/Skipped/.test(c.Terraform.why));
});
test("tailoring never drops a skill the resume already lists", async () => {
  const resume = mkResume(); resume.skills = [{ category: "Tools", items: "AWS, Git, Linux, Jenkins, Ansible, Terraform, Grafana, Prometheus, Kubernetes, Docker, Bitbucket, Confluence, Postman, Jira" }];
  const r = await tailor(["Kafka"], {}, { resume }); assert.ok(/Jira/.test(r.skills[0].items), r.skills[0].items);
});

test("a job keyword that only the old summary mentioned is kept in the new one", async () => {
  const resume = mkResume(); resume.summary = "Engineer at Example Corp. Strong in debugging and problem solving."; resume.experience[1].bullets.pop();
  const r = await tailor(["Docker"], {}, { resume, jd: "Debugging, Docker, AWS, Git, React.js, Spring Boot, REST APIs, Unit Testing" });
  assert.ok(/debugging/i.test(r.summary), r.summary);
});

// ---- answers to "where did you use it?"
test("a tap adds a place, a second tap removes it, and 'only learned' excludes places", () => {
  const [corp, labs] = S.places(mkResume()); let u = S.togglePlace({}, "Node.js", corp);
  assert.strictEqual(S.state(u, "NodeJS"), "used"); u = S.togglePlace(u, "node.js", labs); assert.strictEqual(S.get(u, "Node.js").places.length, 2);
  u = S.toggleLearned(u, "Node.js"); assert.strictEqual(S.state(u, "Node.js"), "learned"); assert.strictEqual(S.find(mkResume(), u, "Node.js").length, 0);
  u = S.toggleLearned(u, "Node.js"); assert.strictEqual(S.state(u, "Node.js"), ""); assert.strictEqual(Object.keys(u).length, 0);
  assert.strictEqual(S.state({}, "constructor"), "");
});
test("an answer survives a changed job title, but not when the company is there twice", () => {
  const u = usedAt(["Docker", "Example Corp"]), r = mkResume(); r.experience[0].role = "Senior Engineer";
  assert.strictEqual(S.find(r, u, "Docker").length, 1);
  r.experience.push({ role: "Lead", company: "Example Corp", bullets: [] }); assert.strictEqual(S.find(r, u, "Docker").length, 0);
});

// ---- vocabulary
test("the wider skill list is recognised, and look-alike words are not", () => {
  const ai = new AIService({});
  const jd = "Kafka, Helm, ArgoCD, Datadog, Splunk, EKS, Hibernate, NestJS, Webpack, OpenStack, Ceph, SAN, iSCSI, KVM, Regression Testing, TestNG, LangChain, RAG, SQL Server, MariaDB, k8s, Postgres and RESTful services";
  const got = ai.termsIn(jd);
  for (const t of ["Helm", "ArgoCD", "Datadog", "Splunk", "EKS", "Hibernate", "NestJS", "Webpack", "OpenStack", "Ceph", "SAN", "iSCSI", "KVM", "Regression Testing", "TestNG", "LangChain", "RAG", "SQL Server", "MariaDB", "Kubernetes", "PostgreSQL", "REST APIs"]) assert.ok(got.includes(t), t + " missing: " + got);
  assert.strictEqual(ai.termsIn("You excel at the helm of our go to market team in San Jose. We spark ideas, express care and R&D matters.").join(), "");
  assert.ok(!ai.termsIn("Spring Boot").includes("Spring")); assert.ok(!ai.termsIn("SQL Server").includes("SQL"));
});
test("a shared last word counts: 'Unit, Integration and Performance Testing'", () => {
  const ai = new AIService({}), line = "Unit, Integration, Automation and Performance Testing";
  for (const t of ["Unit Testing", "Integration Testing", "Performance Testing", "Test Automation"]) assert.ok(ai.hasTerm(line, t), t);
  assert.ok(!ai.hasTerm(line, "Load Testing"));
});
test("tools and practices are told apart, also for names not in the list", () => {
  for (const t of ["Docker", "Git", "SAN", "Kibana", "Acme Queue"]) assert.ok(isTool(t), t);
  for (const t of ["Agile", "REST APIs", "Unit Testing", "distributed systems design"]) assert.ok(!isTool(t), t);
  assert.strictEqual(techSpans("Built with Spring Boot, React.js and C++").map(x => x.term).join(), "Spring Boot,React.js,C++");
});

// ---- AI replies are checked before they reach the resume
const withAi = reply => { const ai = new AIService({ geminiKeys: ["k"] }); ai._callWithFallback = async p => { ai.prompt = p; return JSON.stringify(reply(mkResume())); }; return ai; };
const aiTailor = (ai, add, uses) => ai.tailorResume(add.join(", ") + ", AWS, Spring Boot", mkResume(), "SDE", "Acme", add, { uses });
test("AI may write a confirmed skill into that job, naturally", async () => {
  const ai = withAi(r => { r.experience[0].bullets[0] = "Deployed backend services on AWS with Docker for 3 teams"; return r; });
  const r = await aiTailor(ai, ["Docker"], usedAt(["Docker", "Example Corp"]));
  assert.ok(plainOf(jobOf(r, "Example Corp")).includes("Deployed backend services on AWS with Docker for 3 teams"), allBullets(r));
  assert.ok(/Docker -> experience\[0\]/.test(ai.prompt), "the prompt names the place");
});
test("AI may not write it into another job, change a number, or add an unconfirmed tool", async () => {
  const ai = withAi(r => { r.experience[0].bullets[0] = "Deployed backend services on AWS with Kafka for 3 teams"; r.experience[0].bullets[2] = "Built 12 REST APIs in Spring Boot for orders"; r.experience[1].bullets[0] = "Developed React.js pages with Docker for the admin dashboard"; return r; });
  const r = await aiTailor(ai, ["Docker", "Kafka"], usedAt(["Docker", "Example Corp"])), t = allBullets(r);
  assert.ok(!/Kafka/.test(t), t); assert.ok(!/12 REST/.test(t), t); assert.ok(!/Docker/.test(plainOf(jobOf(r, "Demo Labs")).join()), t);
  assert.ok(/AWS and Docker/.test(t), "the rules place it when the AI's line is refused: " + t);
});
test("what the AI skipped is still written by the rules", async () => {
  const r = await aiTailor(withAi(r => r), ["Docker"], usedAt(["Docker", "Example Corp"])); assert.ok(/AWS and Docker/.test(allBullets(r)), allBullets(r));
});
test("a recruiter note fits LinkedIn's 200 characters and flags invented numbers", async () => {
  const ai = new AIService({ geminiKeys: ["k"] }); ai._callWithFallback = async p => { ai.prompt = p; return "Hi, I build REST APIs in Spring Boot at Example Corp and saw the SDE role at Acme. I have 9 years of experience with it. " + "I would love to talk about the team and the work you do there. ".repeat(4); };
  const m = await ai.generateOutreach("Spring Boot, AWS", mkResume(), { role: "SDE", company: "Acme", to: "recruiter", format: "note" });
  assert.ok(m.text.length <= 200 && /\.$/.test(m.text), m.text.length + m.text); assert.strictEqual(m.check.join(), "9"); assert.ok(/connection note/.test(ai.prompt));
  assert.ok(/refer/.test((await ai.generateOutreach("x", mkResume(), { to: "referral", format: "email" }), ai.prompt)));
});


// ---- import: a wrapped line belongs to its bullet
test("import joins a wrapped line that starts with a number or a capital, but keeps separate bullets", () => {
  const head = "Alex Sample\nalex@example.com\nExperience\nEngineer Jan 2023 - Present\nExample Corp, Austin\n";
  const bullets = t => heuristic(head + t).work[0].bullets;
  const a = bullets("Rebuilt the photo search page for the city library website, where the new index returned results in about\n30 seconds less than before.\nBuilt booking screens for the city library using plain JavaScript and Python, covering Rooms, Desks, Meeting\nTables, and Lockers.\nWrote automated tests for the nightly build.");
  assert.strictEqual(a.length, 3, JSON.stringify(a)); assert.ok(/about 30 seconds/.test(a[0])); assert.ok(/Meeting Tables, and Lockers\.$/.test(a[1]));
  const b = bullets("Built booking screens for the city library using plain JavaScript for all of the Austin and Dallas offices\nWrote automated tests for the nightly build and the release build of all the company products\nMoved reports to a nightly job");
  assert.strictEqual(b.length, 3, "bullets without full stops stay apart: " + JSON.stringify(b));
});

// ---- what a job does not need, and what is only nice to have
test("a skill the job says it does not use or need is no requirement", () => {
  const ai = new AIService({});
  for (const [jd, want] of [["We do not use PHP. Java is a must.", "Java"], ["No prior Kubernetes experience is required, but Docker is.", "Docker"], ["We don\u2019t use Angular, we use React.js.", "React.js"], ["PHP is not required.", ""],
    ["You don't need to be an expert in Go.", "Go"], ["We do not require 5 years of Java.", "Java"], ["No experience required. Java and SQL.", "Java,SQL"], ["There is no downtime allowed on our Kafka cluster.", "Kafka"], ["Not only Java but also Python.", "Java,Python"],
    ["Java is required but Spring is not required.", "Java"], ["Java is a must and PHP is not required.", "Java"], ["Java not required. Go is.", "Go"], ["We have no legacy code and Java is required.", "Java"],
    ["No PHP, no Ruby, just Python.", "Python"], ["Java and PHP are not required, Kotlin is.", "Kotlin"], ["No SQL databases such as MongoDB", "MongoDB,SQL"], ["We do not expect you to know everything in this list: Java, Go", "Go,Java"]])
    assert.strictEqual(ai.termsIn(jd).sort().join(), want, jd);
});
test("nice-to-have skills are marked, counted half and asked last", async () => {
  const ai = new AIService({}), nice = jd => [...ai.analyzeJobFit(jd, {}).nice].sort().join();
  assert.strictEqual(nice("Requirements:\nJava, Docker\nNice to have:\nRust, GraphQL\nResponsibilities:\nBuild with Kafka"), "GraphQL,Rust");
  assert.strictEqual(nice("Java required, Python preferred."), "Python"); assert.strictEqual(nice("Docker (nice to have), Java and Go"), "Docker"); assert.strictEqual(nice("Redis is a plus. Redis cluster work is required."), "");
  assert.strictEqual(nice("The preferred candidate must know Java."), "");
  const r = await ai.scanJobFit("You need Docker and AWS and Kafka every day in this role. Nice to have: Rust, Scala.", mkResume(), { useAi: false });
  assert.strictEqual(r.score, 25);   // 1 of 3 musts + 0 of 2 halves
  assert.strictEqual(r.gaps.map(g => !!g.nice).join(), "false,false,true,true"); assert.strictEqual(r.requirements.filter(x => x.nice).length, 2);
});
test("skills of other fields are recognised", () => {
  const ai = new AIService({}), miss = (jd, list) => list.filter(t => !ai.termsIn(jd).includes(t)).join();
  assert.strictEqual(miss("SIEM, Burp Suite, ISO 27001, threat modelling", ["SIEM", "Burp Suite", "ISO 27001", "Threat Modeling"]), "");
  assert.strictEqual(miss("RTOS, I2C, SPI, CAN bus, Cortex-M", ["RTOS", "I2C", "SPI", "CAN bus", "ARM Cortex"]), "");
  assert.strictEqual(miss("ASP.NET Core, SignalR, Nuxt, SCSS, Xcode", ["ASP.NET Core", "SignalR", "Nuxt.js", "Sass", "Xcode"]), "");
  assert.strictEqual(ai.termsIn("Envoy a message; temporal data; soc teams").join(), "Envoy");
});

// ---- import: every link keeps its place
test("Code, Live and Demo links stay apart, and a Verify link is read", () => {
  const urls = ["https://github.com/x/one", "https://one.example.com", "https://one.example.com/demo", "https://certs.example.com/1", "https://prof.example.com/2"];
  const p = heuristic("Alex Sample\nalex@example.com\nProjects\nOne | React | Code | Live | Demo\nBuilt a page.\nAchievements\n\u2022 Cloud course badge \u2013 Verify\n\u2022 Solved 100 problems \u2013 Details", urls);
  assert.strictEqual(JSON.stringify([p.projects[0].codeUrl, p.projects[0].liveUrl, p.projects[0].demoUrl]), JSON.stringify(urls.slice(0, 3)));
  assert.strictEqual(p.achievements.map(a => a.url).join(), urls.slice(3).join()); assert.ok(!/Verify/.test(p.achievements[0].text));
  const r = D.toResumeProfile(D.fromParsed ? D.fromParsed(p) : D.normalize({ resume: { projects: [{ title: "One", ...p.projects[0] }] } }));
  assert.strictEqual(r.projects[0].links.map(l => l.label).join(), "Code,Live,Demo");
});
test("a fourth project and achievement are on the page and in the LaTeX", () => {
  const R = require("../overleaf-renderer.js"), r = { ...mkResume(), education: [], achievements: ["one award", "two award", "three award", "four award"] };
  r.projects = ["A1", "B2", "C3", "D4"].map(t => ({ title: "Project " + t, techStack: "Go", bullets: ["Built a thing"] }));
  for (const out of [R.buildOverleafResumeHTML(r, { bodyOnly: true }), R.buildOverleafLatexCode(r)]) assert.ok(/Project D4/.test(out) && /four award/.test(out));
});

// ---- a new bullet from the user's own words
const Dr = require("../bullet-draft.js"), CORP = { kind: "experience", name: "Example Corp", role: "Engineer" }, SHOP = { kind: "project", name: "Shop", role: "" };
test("new bullet: own words are tidied to match the other bullets", () => {
  assert.strictEqual(Dr.tidy("  - set up docker for tests. ", ["One.", "Two."]), "Set up docker for tests."); assert.strictEqual(Dr.tidy("set up docker.", ["One", "Two"]), "Set up docker"); assert.strictEqual(Dr.tidy("  "), "");
});
test("new bullet: added once, to that place only, and undo removes just it", () => {
  const p = { work: [{ title: "Engineer", company: "Example Corp", description: "One\nTwo" }, { title: "Intern", company: "Demo Labs", description: "Three" }], resume: { projects: [{ title: "Shop", bullets: "Four" }] } };
  let q = Dr.inProfile(Dr.inProfile(p, CORP, "Used Docker"), CORP, "Used Docker"); assert.strictEqual(q.work[0].description, "One\nTwo\nUsed Docker"); assert.strictEqual(q.work[1].description, "Three"); assert.strictEqual(p.work[0].description, "One\nTwo");
  q = Dr.inProfile(q, CORP, "Used Docker", true); assert.strictEqual(q.work[0].description, "One\nTwo");
  assert.strictEqual(Dr.inProfile(p, SHOP, "Used Redis").resume.projects[0].bullets, "Four\nUsed Redis"); assert.strictEqual(Dr.inProfile(p, { ...CORP, name: "Gone" }, "x y z"), null);
  assert.strictEqual(Dr.inResume(mkResume(), SHOP, "Used Redis").projects[0].bullets.length, 3);
});
const draft = async (reply, words, term = "Docker") => { const ai = new AIService({ geminiKeys: ["k"] }); ai._callWithFallback = async p => { ai.prompt = p; return reply; }; return ai.draftBullet({ term, words, place: CORP, siblings: ["One"] }); };
test("new bullet: a clean AI line is used, a tacked-on benefit is cut", async () => {
  const a = await draft('"Set up a test environment with Docker"', "docker se test environment banaya"); assert.ok(a.ok); assert.strictEqual(a.text, "Set up a test environment with Docker");
  const b = await draft("Set up a test environment with Docker, improving team efficiency.", "docker se test environment banaya"); assert.strictEqual(b.text, "Set up a test environment with Docker");
});
test("new bullet: an invented number or tool, or a lost skill, gives the user's words back", async () => {
  for (const [r, why] of [["Set up 12 test environments with Docker", /number/], ["Set up tests with Docker and Kubernetes", /Kubernetes/], ["Set up a test environment for the team", /left out/], ["", /no usable/]]) {
    const d = await draft(r, "docker se test environment banaya"); assert.ok(!d.ok && why.test(d.note), r + d.note); assert.strictEqual(d.text, "Docker se test environment banaya");
  }
  const c = await draft("Built a reliable test environment with Docker", "docker test environment banaya"); assert.ok(c.ok && c.check.includes("reliable"), JSON.stringify(c));
});

test("a confirmed skill that is only in a bullet also gets into Skills, an unconfirmed one does not", async () => {
  const r = Dr.inResume(mkResume(), CORP, "Set up a test environment with Podman and Nomad"), K = require("../skill-uses.js"), uses = K.togglePlace({}, "Podman", CORP);
  const o = await new AIService({}).tailorResume("We need Podman, Nomad and Java every day.", r, "Engineer", "Acme", [], { uses, terms: ["Podman", "Nomad", "Java"] });
  const skills = o.skills.map(l => l.items).join(); assert.ok(/Podman/.test(skills), skills); assert.ok(!/Nomad/.test(skills), skills);
  assert.strictEqual(skills.split("Podman").length, 2);
});

// ---- skill gap report
const Gap = require("../skill-gap.js"), Ats = require("../ats-check.js"), Trk = require("../tracker-store.js");
test("skill gaps: counts jobs, not mentions, and leaves out jobs without text", () => {
  const apps = [{ company: "A", jobSkills: ["Docker", "Java", "Docker"] }, { company: "B", jobSkills: ["Docker"] }, { company: "C", resumeId: "r1" }, { company: "D" }];
  const r = Gap.report({ apps, history: [{ id: "r1", jd: "old text" }], termsIn: t => (t === "old text" ? ["Docker", "Kafka"] : []), has: t => t === "Java", state: t => (t === "Kafka" ? "learned" : "") });
  assert.strictEqual(r.counted, 3); assert.strictEqual(r.uncounted, 1);
  assert.strictEqual(r.missing.map(x => x.skill + x.jobs).join(), "Docker3,Kafka1"); assert.strictEqual(r.missing[0].percent, 100);
  assert.strictEqual(r.missing[1].state, "learned"); assert.strictEqual(r.have.map(x => x.skill).join(), "Java");
});
test("skill gaps: no jobs gives an empty report", () => { const r = Gap.report({ termsIn: () => [], has: () => false }); assert.strictEqual(r.counted + r.missing.length + r.have.length, 0); });

// ---- ATS check: it must notice what is wrong, not only pass good files
const atsResume = { name: "Alex Sample", contact: { email: "alex@example.com", phone: "+1 555-010-0200" }, skills: [{ category: "Tools", items: "Git, C++, Node.js" }],
  experience: [{ role: "Engineer", company: "Example Corp", date: "Jan 2023 \u2013 Present", bullets: ["Built **REST** APIs for orders"] }], projects: [], education: [{ institution: "Example University", degree: "B.S.", date: "2018 \u2013 2022" }] };
const atsText = "Alex Sample\nalex@example.com | +1 555-010-0200\nEngineer Jan 2023 - Present\nExample Corp\nBuilt REST APIs\nfor orders\nExample University 2018 - 2022 B.S.\nTools: Git, C++, Node.js";
const atsParsed = { personal: { firstName: "Alex", lastName: "Sample", email: "alex@example.com", phone: "5550100200" }, work: [{ title: "Engineer", company: "Example Corp", start: "2023-01" }], education: [{ school: "Example University", start: "2018" }], skillGroups: [{}] };
const level = (r, name) => r.rows.find(x => x.name === name)?.level;
test("ATS check: a clean file passes, also with wrapped lines and other dashes", () => {
  const r = Ats.check(atsResume, { text: atsText, pages: 1 }, atsParsed); assert.strictEqual(r.ok, r.total, JSON.stringify(r.rows));
});
test("ATS check: a lost skill, bullet, email, job date, page count and character are each reported", () => {
  const at = (from, to, parsed = atsParsed, pages = 1) => Ats.check(atsResume, { text: atsText.replace(from, to), pages }, parsed);
  assert.strictEqual(level(at("C++", "C"), "Skills"), "bad"); assert.strictEqual(level(at("for orders", ""), "Bullet points"), "bad");
  assert.strictEqual(level(at("alex@example.com", "", { ...atsParsed, personal: {} }), "Email"), "bad"); assert.strictEqual(level(at("Jan 2023", "Jan"), "Work experience"), "bad");
  assert.strictEqual(level(at("x", "x", atsParsed, 2), "Pages"), "warn"); assert.strictEqual(level(at("Tools", "\uFFFD Tools"), "Characters"), "warn");
});
test("ATS check: text that is there but not understood is a warning, not a failure", () => {
  const r = Ats.check(atsResume, { text: atsText, pages: 1 }, { personal: {}, work: [], education: [], skillGroups: [] });
  for (const n of ["Name", "Email", "Phone", "Work experience", "Education", "Skills"]) assert.strictEqual(level(r, n), "warn", n);
});

test("ATS check: lines hidden to fit one page are named as such, not as unreadable", () => {
  const more = { ...atsResume, experience: [{ ...atsResume.experience[0], bullets: [...atsResume.experience[0].bullets, "Moved reports to a nightly job"] }] };
  assert.strictEqual(level(Ats.check(more, { text: atsText, pages: 1 }, atsParsed), "Bullet points"), "bad");
  const r = Ats.check(more, { text: atsText, pages: 1 }, atsParsed, ["Moved reports to a nightly job"]);
  assert.strictEqual(level(r, "Bullet points"), "ok"); assert.strictEqual(level(r, "Left out"), "warn");
});

// ---- job skills and messages are kept with the job
test("job skills are stored with a saved or tailored job, and a later save without text keeps them", () => {
  let st = Trk.applyToJob({}, { company: "Acme", role: "SDE", url: "https://a.example.com/1", jobSkills: ["Docker"] }, "Saved");
  st = Trk.applyToJob(st, { company: "Acme", role: "SDE", url: "https://a.example.com/1" }, "Applied");
  assert.strictEqual(st.applications.length, 1); assert.strictEqual(st.applications[0].jobSkills.join(), "Docker"); assert.strictEqual(st.applications[0].status, "Applied");
});
test("messages: one per job and kind", () => {
  const job = { company: "Acme", role: "SDE", url: "https://a.example.com/1" };
  let l = Trk.putMessage([], { ...job, kind: "recruiter-note", text: "one" }); l = Trk.putMessage(l, { ...job, kind: "referral-email", text: "two" }); l = Trk.putMessage(l, { ...job, kind: "recruiter-note", text: "three" });
  assert.strictEqual(l.length, 2); assert.strictEqual(Trk.findMessage(l, "recruiter-note", job).text, "three"); assert.strictEqual(Trk.findMessage(l, "referral-email", job).text, "two");
  assert.ok(!Trk.findMessage(l, "recruiter-note", { company: "Beta", role: "SDE", url: "https://b.example.com/1" }));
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
