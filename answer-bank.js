// answer-bank.js - answers the user approved once, reused for the same question on other forms.
// Pure functions (no chrome.* calls): used by the content script, the side panel, the editor and Node tests.
// Entry: { id, q, a, company, at }. company "" = use anywhere; a name = only for that company.
(function (root) {
  const MAX = 200, MAX_Q = 300, MAX_A = 4000;
  const clean = v => String(v || "").replace(/\s+/g, " ").trim();
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  // ---------- Companies ----------
  const companyKey = c => clean(c).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").replace(/\b(inc|llc|ltd|limited|pvt|private|corp|corporation|gmbh|plc|co|technologies|technology|the)\b/g, " ").replace(/\s+/g, " ").trim();
  // Names the page reader returns when it only knows the job site, not the employer.
  const NOT_A_COMPANY = /^(|target employer|one company|greenhouse|boards|job boards|lever|jobs|careers?|apply|ashby|ashbyhq|workday|myworkdayjobs|smartrecruiters|workable|icims|jobvite|bamboohr|linkedin|indeed|naukri|glassdoor|wellfound|instahyre|internshala|localhost|www)$/;
  const knownCompany = c => !NOT_A_COMPANY.test(companyKey(c));
  const sameCompany = (a, b) => knownCompany(a) && knownCompany(b) && companyKey(a) === companyKey(b);

  // ---------- Questions ----------
  const STOP = new Set(("a an the is are was were be been am do does did you your yours i my me we our us to of for in on at with and or if this that these those it its as by from " +
    "have has had will would can could should may please kindly tell describe explain share provide give enter select choose list briefly short detail details answer question optional required " +
    "what which how who any some about there here so also etc us").split(" "));
  const stem = w => (w.length <= 3 || /\d/.test(w) ? w : w.replace(/(ations?|ating|ated|ate)$/, "").replace(/(ies|ied)$/, "y").replace(/(ing|ed|es|s|e)$/, "") || w);
  function tokens(q, company = "") {
    let t = " " + clean(q).toLowerCase().replace(/[’']/g, "") + " ";
    const c = companyKey(company);
    t = t.replace(/[^\p{L}\p{N}+#.]+/gu, " ").replace(/\.(?=\s|$)/g, " ");
    if (c && knownCompany(company)) t = t.split(` ${c} `).join(" ");
    return new Set(t.split(/\s+/).filter(w => w && !STOP.has(w)).map(stem));
  }
  // Is this about one employer ("Why do you want to work here?"), so the answer must not be reused elsewhere?
  function isCompanySpecific(q, a = "", company = "") {
    const c = companyKey(company), has = s => c.length >= 3 && knownCompany(company) && ` ${companyKey(s)} `.includes(` ${c} `);
    if (has(q) || has(a)) return true;
    const s = clean(q).toLowerCase();
    return /\b(this|our|the) (company|role|position|team|job|opportunity|mission|product)\b|\b(join|joining|work|working|interested|interest) (with|at|for|in) (us|our|this)\b|\bwork(ing)? here\b|\bjoin(ing)? (us|our)\b|\bwhy (us|here|do you want|are you interested|this)\b|know about us|worked (here|for us|with us)|\b(employee|employed|relative|friend)s?\b.*\b(here|us|our|company)\b/.test(s);
  }

  // "same": safe to fill. "similar": only worth showing to the user. Questions whose key words differ never count as the same
  // ("years with Java" and "years with Python"), however alike they look.
  function compare(q1, q2, { c1 = "", c2 = "", longAnswer = false } = {}) {
    const a = tokens(q1, c1), b = tokens(q2, c2);
    if (!a.size || !b.size) return clean(q1).toLowerCase() === clean(q2).toLowerCase() ? "same" : "";
    const shared = [...a].filter(x => b.has(x)).length;
    if (shared === a.size && shared === b.size) return "same";
    const dice = 2 * shared / (a.size + b.size);
    const extra = [...a, ...b].filter(x => !(a.has(x) && b.has(x)));
    const subset = shared === Math.min(a.size, b.size);
    if (longAnswer && subset && shared >= 4 && dice >= 0.8 && !extra.some(x => /^(not|without|never|no|\d.*)$/.test(x))) return "same";
    return dice >= 0.6 ? "similar" : "";
  }

  // Best saved answer for a question: { answer } to fill in, or { hint } to only show (other company, or merely similar).
  function find(bank, question, company = "") {
    let hint = null;
    for (const e of bank || []) {
      if (!e?.q || !e?.a) continue;
      const long = e.a.length >= 80;
      const m = compare(e.q, question, { c1: e.company, c2: company, longAnswer: long });
      if (!m) continue;
      const usable = !e.company || sameCompany(e.company, company);
      if (m === "same" && usable) return { answer: e.a, id: e.id };
      if (long && !hint) hint = { q: e.q, a: e.a, company: e.company || "" };
    }
    return hint ? { hint } : null;
  }

  // Add or correct an answer. The same question (and the same company scope) is replaced, never duplicated.
  function put(bank, { q, a, company = "" }, now = Date.now()) {
    const entry = { q: clean(q).slice(0, MAX_Q), a: String(a || "").trim().slice(0, MAX_A), company: clean(company) };
    if (!entry.q || !entry.a) return bank || [];
    const list = (bank || []).slice();
    const at = list.findIndex(e => companyKey(e.company) === companyKey(entry.company) && compare(e.q, entry.q, { c1: e.company, c2: entry.company }) === "same");
    const id = at >= 0 ? list.splice(at, 1)[0].id : newId();
    return [{ id, ...entry, at: now }, ...list].slice(0, MAX);
  }

  // What "Save my answers" should store for one answered question.
  const scopeFor = (q, a, company) => (isCompanySpecific(q, a, company) ? (knownCompany(company) ? clean(company) : "One company") : "");
  const remove = (bank, id) => (bank || []).filter(e => e.id !== id);

  // ---------- Questions waiting for an answer ----------
  // Entry: { q, options, company, job, host, at }. company is the scope the answer will get; job is where it was asked.
  const MAX_PENDING = 100;
  // Drop the ones answered since they were recorded.
  const openPending = (pending, bank) => (pending || []).filter(p => !find(bank, p.q, p.company || p.job)?.answer);

  // Add questions Autofill left blank. Newest first, no duplicates.
  function addPending(pending, bank, items, { company = "", host = "" } = {}, now = Date.now()) {
    let list = openPending(pending, bank);
    for (const it of items || []) {
      const q = clean(it.q).slice(0, MAX_Q), scope = scopeFor(q, "", company);
      // "One company": the employer is unknown, so a saved answer could never be filled anywhere.
      if (!q || scope === "One company" || find(bank, q, company)?.answer) continue;
      const same = p => companyKey(p.company) === companyKey(scope) && compare(p.q, q, { c1: p.job, c2: company }) === "same";
      const old = list.find(same);
      const options = it.options?.length ? it.options : old?.options || [];
      list = [{ q, options, ...(it.multi ? { multi: true } : {}), company: scope, job: clean(company), host, at: now }, ...list.filter(p => !same(p))];
    }
    return list.slice(0, MAX_PENDING);
  }

  const api = { MAX, addPending, openPending, find, put, remove, compare, isCompanySpecific, sameCompany, scopeFor, knownCompany };
  root.AegisAnswers = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
