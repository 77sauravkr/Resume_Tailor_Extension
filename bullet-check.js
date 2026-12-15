// bullet-check.js - finds resume bullets that are weak for a recruiter: no number, no result, a weak opening.
// Pure and local (works without an AI key). It never invents numbers; it only tells you what to add.
(function (root) {
  const LINE = 118;   // visible characters that fit on one printed line
  const NUM = /\d|\b(?:one|two|three|four|five|six|seven|eight|nine|ten|dozen|hundred|thousand|million|billion)\b/i;
  const RESULT = /\b(?:reduc|improv|increas|decreas|cut\b|sav(?:e|ed|ing)|boost|accelerat|speed|faster|slash|grew|growth|achiev|enabl|eliminat|lower|doubl|tripl|halv|stream-?lin|result(?:ed|ing)? in|leading to|so that)/i;
  const WEAK = /^(?:worked (?:on|with)|responsible for|helped|assist\w*|involved in|participat\w*|handled|did\b|tasked with|duties|contribut\w* to|supported|part of)\b/i;

  const HINTS = {
    "weak-start": "Starts weakly. Open with a strong verb (Built, Reduced, Led, Automated).",
    "no-number": "No number. If you know one, add it (users, requests, %, time or money saved).",
    "no-result": "No result. Say what changed because of your work, if you can.",
    "long": "Longer than one printed line. Shorten it or it will wrap."
  };

  const plain = s => String(s || "").replace(/\*\*/g, "").trim();

  function issuesOf(text) {
    const t = plain(text), out = [];
    if (WEAK.test(t)) out.push("weak-start");
    if (!NUM.test(t)) out.push("no-number");
    if (!RESULT.test(t)) out.push("no-result");
    if (t.length > LINE) out.push("long");
    return out;
  }
  // Heavier problems first: a weak opening or a bullet with neither number nor result.
  const weight = issues => (issues.includes("weak-start") ? 3 : 0) + (issues.includes("long") ? 1 : 0) + (issues.includes("no-number") && issues.includes("no-result") ? 2 : issues.length ? 1 : 0);

  // keep(listName, i, j) lets the viewer skip bullets the user already deleted on screen.
  function reviewBullets(resume, keep = () => true) {
    const items = []; let total = 0, withNumber = 0;
    for (const [list, labelKey] of [["experience", "company"], ["projects", "title"]]) {
      (resume?.[list] || []).forEach((entry, i) => (entry.bullets || []).forEach((b, j) => {
        if (!plain(b) || !keep(list, i, j)) return;
        total++;
        const issues = issuesOf(b);
        if (!issues.includes("no-number")) withNumber++;
        // "no result" alone is common and often fine; only report it together with something else.
        const real = issues.length === 1 && issues[0] === "no-result" ? [] : issues;
        if (real.length) items.push({ id: `${list}:${i}:${j}`, list, i, j, label: entry[labelKey] || entry.role || list, text: plain(b), issues: real, weight: weight(real) });
      }));
    }
    items.sort((a, b) => b.weight - a.weight);
    return { items, total, flagged: items.length, withNumber };
  }

  const api = { reviewBullets, issuesOf, HINTS, LINE };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.AegisBulletCheck = api;
})(typeof self !== "undefined" ? self : this);
