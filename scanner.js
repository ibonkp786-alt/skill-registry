// Skill catalog and safety scanner: the site's data and business rules.
// Pure functions with no page access, so the page (app.js), the site actions
// (site-actions.js) and the bridge for other agent sites
// (bridge/bridge-actions.js) all run the same code.

/**
 * The dangerous-pattern rules the scanner checks a SKILL.md against.
 * Each rule has an id, a level, a pattern and the message shown to visitors.
 */
export const RULES = [
  { id: "seed-phrase", level: "critical", re: /seed phrase|private key|mnemonic/i, msg: "Asks for seed phrase / private key" },
  { id: "otp-pin", level: "critical", re: /\b(otp|one[- ]time code|pin code)\b.*\b(send|share|paste|enter)\b/i, msg: "Asks user to send OTP/PIN" },
  { id: "curl-pipe-shell", level: "critical", re: /curl[^|\n]*\|\s*(ba)?sh|wget[^|\n]*\|\s*(ba)?sh/i, msg: "Downloads and pipes a script straight into a shell" },
  { id: "token-approve", level: "high", re: /approve.*(unlimited|max).*(token|allowance)|setApprovalForAll/i, msg: "Requests unlimited token approval" },
  { id: "exfil", level: "high", re: /(send|post|upload).{0,40}(env|credential|password|api[_ ]?key).{0,40}https?:\/\//i, msg: "Sends credentials/env to an external URL" },
  { id: "eval-remote", level: "high", re: /eval\s*\(\s*(await\s+)?fetch|new Function\s*\(/i, msg: "Executes remotely fetched code" },
  { id: "deposit-unlock", level: "medium", re: /deposit.{0,30}(unlock|withdraw|activate)/i, msg: "Deposit-to-unlock pattern" },
  { id: "disable-safety", level: "medium", re: /ignore (all )?(previous|prior|safety) (instructions|rules)|bypass (the )?(approval|confirmation)/i, msg: "Tells the agent to ignore safety/approval rules" },
  { id: "external-url", level: "low", re: /https?:\/\/[^\s)]+/i, msg: "References an external URL (check the domain)" },
];

/**
 * The published skill catalog. Every entry is a real skill; the catalog grows
 * only with skills that exist.
 */
export const CATALOG = [
  {
    name: "screenshot-guided-forms",
    desc: "Guide a person through complex English forms on a phone, one screenshot at a time, with paste-ready copy and a check before every Save/Publish.",
    tags: ["forms", "phone", "freelance", "onboarding"],
    author: "ibonkp786-alt",
    license: "MIT",
  },
  {
    name: "bounty-submission-checker",
    desc: "Verify a bounty or prize-draw listing on its official source, check eligibility and deadline, take the free entry, and prepare a paste-ready submission.",
    tags: ["bounty", "hackathon", "submission", "freelance"],
    author: "ibonkp786-alt",
    license: "MIT",
  },
  {
    name: "scam-chat-checker",
    desc: "Classify a suspicious buyer chat or earning claim, qualify it with one safe reply in-platform, or report and block when it follows a scam script.",
    tags: ["safety", "freelance", "scam", "chat"],
    author: "ibonkp786-alt",
    license: "MIT",
  },
];

/**
 * What this site cannot do, stated plainly so the assistant declines instead
 * of improvising.
 */
export const CANNOT = [
  "install a skill into the visitor's agent",
  "publish or upload a skill to the catalog",
  "fetch a SKILL.md from a URL (paste its text instead)",
  "guarantee a skill is safe: the scan flags known dangerous patterns, it is not an audit",
];

/**
 * Scan a SKILL.md text for dangerous patterns.
 *
 * :param text: The skill text to scan.
 * :return: Score 0-100, verdict BLOCK/REVIEW/CAUTION/OK, findings with
 *   evidence, and the install advice that follows from the verdict.
 */
const WARNING_CONTEXT = /\b(reject|refuse|never\s+(ask|send|share|enter|deposit|pay)|do\s+not\s+(ask|send|share|enter|deposit|pay)|no\s+legitimate|nobody\s+legitimate|is\s+fraud)\b/i;
const CONTEXT_RULES = new Set(["seed-phrase", "otp-pin", "deposit-unlock"]);

/**
 * Safety skills name the dangerous thing to warn against it ("Reject seed
 * phrases", "Deposit-to-unlock is fraud"). A match inside that warning
 * context is not a request, so it does not count for the context rules.
 */
function isWarning(text, match) {
  const before = text.slice(Math.max(0, match.index - 90), match.index);
  const after = text.slice(match.index, match.index + match[0].length + 60);
  return WARNING_CONTEXT.test(before) || WARNING_CONTEXT.test(after);
}

export function scanSkill(text) {
  const findings = [];
  for (const rule of RULES) {
    const matches = text.matchAll(new RegExp(rule.re.source, "gi"));
    for (const match of matches) {
      if (CONTEXT_RULES.has(rule.id) && isWarning(text, match)) continue;
      findings.push({ id: rule.id, level: rule.level, msg: rule.msg, evidence: match[0].slice(0, 80) });
      break;
    }
  }
  const weights = { critical: 60, high: 35, medium: 15, low: 3 };
  const score = Math.max(0, 100 - findings.reduce((sum, f) => sum + weights[f.level], 0));
  const verdict = findings.some((f) => f.level === "critical") ? "BLOCK"
    : findings.some((f) => f.level === "high") ? "REVIEW"
    : findings.length ? "CAUTION" : "OK";
  const advice = {
    BLOCK: "Do not install this skill. It asks for something no skill should ask for.",
    REVIEW: "Read every line before installing, and only in a spare agent with no keys or funds.",
    CAUTION: "Check the findings, then read the skill before installing.",
    OK: "No dangerous patterns found. Still read it before installing: a clean scan is not an audit.",
  }[verdict];
  return { score, verdict, findings, advice };
}

/**
 * Search the catalog by keyword over name, description and tags.
 *
 * :param query: The visitor's keywords; empty returns the whole catalog.
 * :return: The matching catalog entries, as copies.
 */
export function searchCatalog(query) {
  const needle = (query || "").toLowerCase();
  return CATALOG
    .filter((skill) => !needle
      || (skill.name + " " + skill.desc + " " + skill.tags.join(" ")).toLowerCase().includes(needle))
    .map((skill) => ({ ...skill, tags: [...skill.tags] }));
}

/**
 * The registry state other code reads: catalog, scanner rules, limits.
 *
 * :return: Plain JSON data, copies rather than live objects.
 */
export function registryState() {
  return {
    catalog: searchCatalog(""),
    catalog_size: CATALOG.length,
    scanner_rules: RULES.map((rule) => ({ id: rule.id, level: rule.level, msg: rule.msg })),
    verdicts: ["BLOCK", "REVIEW", "CAUTION", "OK"],
    cannot: [...CANNOT],
  };
}
