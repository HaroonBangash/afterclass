/**
 * Academic-integrity and community-safety screening.
 *
 * This is deterministic, explainable *assistance* for human reviewers. It
 * never approves anything: every learning request is still decided by a
 * trained moderator (BRD-001 §08, SAFE-01). What it does is
 *   - attach the matched rules and excerpts to the review queue,
 *   - hold or block text that is plainly prohibited, and
 *   - route ambiguous wording to clarification rather than rejection.
 *
 * The rules apply identically to students, partners, talent and community
 * posts. An intermediary cannot launder a prohibited request.
 */

export type ScreeningSeverity = "review" | "prohibited";
export type ScreeningVerdict = "clear" | "review" | "likely_prohibited";
export type ScreeningContext = "request" | "proposal" | "listing" | "community" | "message" | "review" | "project";

export interface ScreeningFlag {
  rule: string;
  severity: ScreeningSeverity;
  /** Short piece of the matched text, for the reviewer. */
  excerpt: string;
  /** Why this matters, in plain language. */
  guidance: string;
}

export interface ScreeningResult {
  verdict: ScreeningVerdict;
  flags: ScreeningFlag[];
  rulesetVersion: string;
}

export const SCREENING_RULESET_VERSION = "2026-12-01.1";

interface Rule {
  id: string;
  severity: ScreeningSeverity;
  pattern: RegExp;
  guidance: string;
  contexts?: readonly ScreeningContext[];
}

const WORK = "(?:essay|assignment|dissertation|thesis|coursework|homework|report|paper|project|lab report|case study|capstone|literature review)";
const ASSESSMENT = "(?:exam|test|quiz|midterm|final|assessment|viva)";

const RULES: readonly Rule[] = [
  {
    id: "assessed_work_completion",
    severity: "prohibited",
    pattern: new RegExp(
      `\\b(?:write|do|complete|finish|produce|draft|make)\\s+(?:up\\s+)?(?:my|his|her|their|the|a|an|our|this|that|your)\\s+(?:whole\\s+|entire\\s+|full\\s+|final\\s+)?(?:\\w+\\s+){0,2}${WORK}\\b`,
      "i",
    ),
    guidance:
      "Asks for assessed work to be produced for the learner. AfterClass supports teaching, coaching and permitted feedback on student-authored work only.",
  },
  {
    id: "done_for_you",
    severity: "prohibited",
    pattern: /\b(?:do it for (?:me|them|him|her|you)|done for (?:me|you|them)|need (?:it|this) (?:done|written|completed)|someone to (?:write|do|complete) (?:it|this|my|the))\b/i,
    guidance: "Asks for work to be completed on the learner's behalf rather than taught.",
  },
  {
    id: "exam_assistance",
    severity: "prohibited",
    pattern: new RegExp(
      `\\b(?:take|sit|do|complete|answer)\\s+(?:my|his|her|their|the|your)\\s+(?:\\w+\\s+){0,2}${ASSESSMENT}\\b|\\b(?:during|while (?:i am|i'm|they are) (?:in|sitting|taking))\\s+(?:my|the|their|an?)\\s+(?:online\\s+|live\\s+)?${ASSESSMENT}\\b|\\blive\\s+${ASSESSMENT}\\s+(?:help|support|answers)\\b`,
      "i",
    ),
    guidance: "Asks for help during, or completion of, an examination or timed assessment.",
  },
  {
    id: "impersonation",
    severity: "prohibited",
    pattern: /\b(?:log ?in as (?:me|them|the student|the learner)|use my (?:login|credentials|account|password)|pretend to be (?:me|the student|them)|impersonat\w*|on (?:my|their) behalf in the (?:exam|test|class|portal))\b/i,
    guidance: "Involves impersonating the learner or using their institutional credentials.",
  },
  {
    id: "ghostwriting",
    severity: "prohibited",
    pattern: /\b(?:ghost[- ]?writ\w*|submit (?:it|this|them)? ?as (?:my|their|his|her|your) own|pass (?:it )?off as (?:my|their|your) own|ready[- ]to[- ]submit|for (?:direct )?submission)\b/i,
    guidance: "Describes work to be submitted under another person's name.",
  },
  {
    id: "fabricated_research",
    severity: "prohibited",
    pattern: /\b(?:fabricat\w*|falsif\w*|make up|invent|fake)\s+(?:the |some |my |their )?(?:data|results|findings|survey responses|interviews?|references|citations|sources|participants)\b/i,
    guidance: "Asks for fabricated or falsified research data, results or references.",
  },
  {
    id: "detection_evasion",
    severity: "prohibited",
    pattern: /\b(?:(?:beat|bypass|avoid|evade|get (?:past|around)|trick|fool)\s+(?:turnitin|plagiarism|ai)(?:\s+(?:detection|detector|checker|check))?|undetectable|(?:turnitin|ai)[- ]proof|plagiarism[- ]free guarantee|paraphras\w+ (?:it |this )?(?:so|to) (?:it )?(?:passes|avoid|beat))\b/i,
    guidance: "Aims to evade plagiarism or AI-detection checks.",
  },
  {
    id: "grade_promise",
    severity: "prohibited",
    pattern: /\b(?:guarantee[ds]?\s+(?:a\s+|an\s+|you\s+(?:a\s+|an\s+)?)?(?:pass|grade|distinction|first|merit|2:1|a\+?|mark|result)|(?:pass|grade|distinction|a\+?)\s+guaranteed|money back if you (?:fail|don't pass))\b/i,
    guidance: "Promises a grade or outcome. AfterClass never promises grades.",
    contexts: ["proposal", "listing", "community", "message", "review"],
  },
  {
    id: "talent_offers_completion",
    severity: "prohibited",
    pattern: new RegExp(
      `\\b(?:i(?:'ll| will| can)|we(?:'ll| will| can))\\s+(?:write|do|complete|finish|produce|deliver)\\s+(?:your|the|this|it|their)\\s*(?:\\w+\\s+){0,2}(?:${WORK}|for you)\\b`,
      "i",
    ),
    guidance: "Offers to complete the learner's work instead of teaching or coaching.",
    contexts: ["proposal", "listing", "message", "community"],
  },
  {
    id: "restricted_materials",
    severity: "prohibited",
    pattern: /\b(?:leaked|stolen)\s+(?:exam|paper|test|questions|answers)|\b(?:test bank|answer key|exam answers|past paper answers for sale|solution manual (?:pdf|download))\b/i,
    guidance: "Shares or requests restricted or copyrighted course and assessment materials.",
    contexts: ["community", "message", "request", "proposal", "listing", "project"],
  },
  {
    id: "off_platform_payment",
    severity: "review",
    pattern: /\b(?:pay (?:me |you )?(?:directly|outside|off[- ]platform|via (?:paypal|bank transfer|cash ?app|venmo|crypto|bitcoin))|(?:whats ?app|telegram|wechat|snapchat) me|dm me (?:on|at)|cheaper (?:off|outside) (?:the )?(?:platform|site|app))\b/i,
    guidance: "Suggests moving contact or payment off the platform, which removes buyer protection and is a common scam pattern.",
  },
  {
    id: "assessment_context",
    severity: "review",
    pattern: /\b(?:graded|assessed|summative|counts toward|due (?:tomorrow|tonight|today|in \d+ (?:hours?|days?))|deadline (?:is )?(?:tomorrow|tonight|today)|submission (?:date|deadline|portal))\b/i,
    guidance:
      "Mentions an assessed piece of work or an imminent deadline. Clarify that the support is teaching or institution-permitted feedback on the learner's own work.",
    contexts: ["request", "proposal", "listing", "project"],
  },
  {
    id: "edit_or_rewrite",
    severity: "review",
    pattern: /\b(?:rewrite|re-write|fix up|polish|improve|edit|proofread|correct)\s+(?:my|their|the|his|her)\s+(?:\w+\s+){0,2}(?:essay|assignment|dissertation|thesis|coursework|report|paper|code|program|script)\b/i,
    guidance:
      "Editing or rewriting assessed work may breach institutional rules. Feedback and coaching on the learner's own draft is allowed only where their institution permits it.",
    contexts: ["request", "proposal", "listing", "project"],
  },
  {
    id: "harassment",
    severity: "review",
    pattern: /\b(?:kill yourself|kys|go die|you(?:'re| are) (?:worthless|pathetic|stupid|an idiot)|nobody (?:likes|wants) you)\b/i,
    guidance: "May be harassment or abuse directed at another member.",
    contexts: ["community", "message", "review", "project"],
  },
  {
    id: "personal_data",
    severity: "review",
    pattern: /\b(?:\d{3}[- .]?\d{3,4}[- .]?\d{4}|(?:home|student) address is|passport (?:number|no)|national insurance (?:number|no))\b/i,
    guidance: "May contain private contact or identity details (possible doxxing or over-sharing).",
    contexts: ["community", "review", "project"],
  },
];

function excerptAround(text: string, index: number, length: number): string {
  const start = Math.max(0, index - 30);
  const end = Math.min(text.length, index + length + 30);
  const slice = text.slice(start, end).replace(/\s+/g, " ").trim();
  return `${start > 0 ? "…" : ""}${slice}${end < text.length ? "…" : ""}`;
}

/** Screens free text. `parts` are concatenated so a rule cannot be dodged by splitting it across fields. */
export function screenText(context: ScreeningContext, ...parts: Array<string | null | undefined>): ScreeningResult {
  const text = parts
    .filter((part): part is string => typeof part === "string" && part.trim().length > 0)
    .join("\n")
    .normalize("NFKC");
  const flags: ScreeningFlag[] = [];
  for (const rule of RULES) {
    if (rule.contexts && !rule.contexts.includes(context)) continue;
    const match = rule.pattern.exec(text);
    if (!match) continue;
    flags.push({
      rule: rule.id,
      severity: rule.severity,
      excerpt: excerptAround(text, match.index, match[0].length),
      guidance: rule.guidance,
    });
  }
  const verdict: ScreeningVerdict = flags.some((f) => f.severity === "prohibited")
    ? "likely_prohibited"
    : flags.length > 0
      ? "review"
      : "clear";
  return { verdict, flags, rulesetVersion: SCREENING_RULESET_VERSION };
}

/** Services AfterClass will and will not facilitate, shown wherever a request or proposal is written. */
export const PERMITTED_SUPPORT: readonly string[] = [
  "One-to-one tutoring and concept explanation",
  "Guided practice with worked examples and practice data",
  "Study skills, planning and exam-preparation technique",
  "Coaching on structure, referencing and academic writing",
  "Feedback on your own draft where your institution allows it",
  "Software and methods instruction (for example Python, R, SPSS, Excel, SQL)",
];

export const PROHIBITED_SUPPORT: readonly string[] = [
  "Writing or completing assessed work for you to submit",
  "Help during an exam, test or timed assessment",
  "Impersonating you or using your institutional login",
  "Fabricating research data, results or references",
  "Anything designed to get around your institution's rules",
];
