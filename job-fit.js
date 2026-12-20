// job-fit.js - reads the deal-breakers out of a job description: years, visa, work mode, notice period.
// Pure text rules, no AI and no network. Every finding carries the sentence it came from, so the user can check it.
(function (root) {
  const NUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, fifteen: 15 };
  const N = `(\\d{1,2}|${Object.keys(NUM).join("|")})`;
  const num = s => NUM[String(s).toLowerCase()] ?? Number(s);
  const sentences = text => String(text || "").replace(/\r/g, "").replace(/\b(U\.S\.A?|e\.g|i\.e|yrs?|sr|jr)\./gi, m => m.replace(/\./g, "")).split(/\n+|[;•●▪]|(?<=[.!?])\s+|(?<=[a-z0-9)][.!?])(?=[A-Z][a-z]+ )/)
    .map(s => s.replace(/\s+/g, " ").trim()).filter(Boolean);
  const quote = s => (s.length > 170 ? s.slice(0, 167).replace(/\s+\S*$/, "") + "…" : s);
  const OPTIONAL = /\b(preferred|preferably|nice to have|good to have|a plus|is a plus|bonus|ideally|desirable|desired|advantage)\b/i;

  // ---------- Years ----------
  const YEARS = new RegExp(`(?:${N}\\s*(?:\\+\\s*)?(?:-|–|—|to)\\s*)?${N}\\s*(\\+|plus\\b|or more\\b)?\\s*(?:years?|yrs?)\\b(?!\\s*(?:old|ago|in a row|in business|of history|of growth|contract|warranty|anniversary))`, "gi");
  const NOT_MINE = /\b(we|we've|our|us|company|founded|established|team)\b[^.]{0,50}$/i;
  function years(list) {
    const found = [];
    for (const s of list) {
      if (!/experience|\bexp\b|background|track record|\b(years?|yrs?)\s+(in|as|with|working|building|developing|writing)\b/i.test(s)) continue;
      const here = [];
      for (const m of s.matchAll(YEARS)) {
        if (NOT_MINE.test(s.slice(0, m.index)) && !/\b(you|candidate|looking for|seeking|need|require|minimum|at least)\b/i.test(s.slice(0, m.index))) continue;
        const lo = m[1] ? num(m[1]) : num(m[2]), hi = m[1] ? num(m[2]) : null;
        if (lo > 20 || (hi !== null && hi < lo)) continue;
        here.push({ min: lo, max: hi, text: hi !== null ? `${lo}-${hi}` : `${lo}+`, s });
      }
      if (!here.length) continue;
      // "BS with 5 years or MS with 3 years": the easiest route counts.
      const pick = here.length > 1 && /\bor\b/i.test(s) ? here.reduce((a, b) => (b.min < a.min ? b : a)) : here.reduce((a, b) => (b.min > a.min ? b : a));
      found.push({ ...pick, optional: OPTIONAL.test(s) });
    }
    const must = found.filter(f => !f.optional), from = must.length ? must : found;
    return from.length ? from.reduce((a, b) => (b.min > a.min ? b : a)) : null;
  }

  // ---------- Notice period, in days ----------
  function days(text) {
    const t = String(text || "").toLowerCase();
    if (/immediate|\bnone\b|no notice|serving.*(0|zero)/.test(t)) return 0;
    const m = t.match(new RegExp(`${N}\\s*\\+?\\s*(day|week|month)`)) || (/^\s*\d{1,3}\s*$/.test(t) ? [null, t.trim(), "day"] : null);
    return m ? num(m[1]) * { day: 1, week: 7, month: 30 }[m[2]] : null;
  }

  const first = (list, re, not) => list.find(s => re.test(s) && !(not && not.test(s)));

  // profile = the normalized autofill profile; totalYears = number from the work history (null if unknown).
  function check(jd, { profile = {}, totalYears = null } = {}) {
    const list = sentences(jd), out = [];
    const eeo = profile.eeo || {}, pref = profile.preferences || {};
    const add = (kind, level, text, s) => out.push({ kind, level, text, quote: s ? quote(s) : "" });

    const y = years(list);
    if (y) {
      const asks = `Asks for ${y.text} years${y.optional ? " (preferred)" : ""}`;
      if (totalYears == null) add("years", "info", `${asks}.`, y.s);
      else {
        const mine = `your work history adds up to ${totalYears}`;
        if (totalYears + 0.05 >= y.min) add("years", y.max !== null && totalYears > y.max + 1 ? "info" : "ok", `${asks}, ${mine}.`, y.s);
        else add("years", y.optional || y.min - totalYears <= 1 ? "info" : "warn", `${asks}, ${mine}.`, y.s);
      }
    }

    const needsVisa = /^yes/i.test(eeo.sponsorship || "");
    const noVisa = first(list, /\b(no|not|unable|cannot|can't|won't|don't|doesn't|without)\b[^.]{0,80}\b(sponsor\w*|visa)\b|\bsponsorship\b[^.]{0,40}\b(not|unavailable)\b/i, /\bno (problem|issue)|not a problem|sponsor\w*\s+(events?|teams?|conferences?|meetups?)/i);
    const yesVisa = first(list, /\b(visa )?sponsorship\b[^.]{0,30}\b(available|offered|provided|possible)\b|\b(we|will|can|offer|provide)\b[^.]{0,40}\bsponsor(ship)?\b/i, /\b(no|not|unable|cannot|can't|won't|don't|without)\b/i);
    if (noVisa) add("visa", needsVisa ? "warn" : "info", needsVisa ? "No visa sponsorship, and your profile says you need it." : "No visa sponsorship.", noVisa);
    else if (yesVisa) add("visa", "ok", "Visa sponsorship is mentioned as available.", yesVisa);
    const citizen = first(list, /\b(citizens?(hip)?)\b[^.]{0,40}\b(only|required|must)\b|\b(must be|only|require[sd]?)\b[^.]{0,40}\bcitizen(s|ship)?\b|\bsecurity clearance\b/i, /regardless of|without regard|discriminat|equal opportunity|senior citizen/i);
    if (citizen) add("citizen", "warn", /clearance/i.test(citizen) ? "Mentions a security clearance." : "Mentions a citizenship rule.", citizen);

    const hybrid = first(list, /\bhybrid\b(?!\s*(cloud|app|mobile|infra|environment|architecture|storage|search|model|deploy|system|solution|database|network|it\b))/i);
    const office = first(list, /\b(on-?site|on site|in[- ]office|work from (the |our )?office|wfo|in-person)\b/i, /\b(on-?site|in-person)\s+(interview|gym|support|cafeteria|canteen|parking|customer|event|training|visit|meal|meet)|not (on-?site|in[- ]office)|\bor remote\b|remote or\b|remote,|no (on-?site|office)/i);
    const remote = first(list, /\b(fully|100%|completely|permanent(ly)?)[- ]remote\b|\bremote[- ](position|role|job|work|first|opportunity|friendly|only)\b|\b(position|role|job) is remote\b|\bwork from (home|anywhere)\b|\blocation\s*:?\s*remote\b|\bremote\s*\(|^remote\b/i, /\b(not|no|isn't)\b[^.]{0,20}\b(remote|work from home)\b/i);
    const noRemote = first(list, /\b(not|no|isn't)\b[^.]{0,20}\b(remote|work from home)\b/i);
    const want = pref.workMode || "";
    const mode = hybrid ? ["Hybrid", hybrid] : office || noRemote ? ["On-site", office || noRemote] : remote ? ["Remote", remote] : null;
    if (mode) {
      const [name, s] = mode;
      const d = name === "Hybrid" && s.match(new RegExp(`${N}\\s*(?:-\\s*${N}\\s*)?days?`, "i"));
      const clash = want && want !== "Any" && want !== name && !(want === "Hybrid" && name === "Remote");
      add("mode", clash ? "warn" : want && want !== "Any" ? "ok" : "info", `${name}${d ? ` (${d[0].toLowerCase()} mentioned)` : ""}${clash ? `, and you want ${want}` : ""}.`, s);
    }

    const ns = first(list, /notice period|immediate(ly)? (joiners?|available|start|joining)|join(ing)? immediately|join within/i);
    if (ns) {
      const asks = days(ns), mine = days(pref.noticePeriod);
      const label = asks === 0 ? "Wants someone who can join immediately" : asks ? `Mentions ${asks} days' notice or joining time` : "Mentions a notice period";
      add("notice", asks !== null && mine !== null && mine > asks ? "warn" : "info", mine === null ? `${label}.` : `${label}, yours is ${mine === 0 ? "immediate" : mine + " days"}.`, ns);
    }
    const rank = { warn: 0, info: 1, ok: 2 };
    return out.sort((a, b) => rank[a.level] - rank[b.level]);
  }

  const api = { check, days };
  root.AegisFit = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
