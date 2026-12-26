export const MAX_BYTES = 5 * 1024 * 1024;
export const severity = {
  misleadingLink: "high",
  embeddedLogin: "high",
  doubleExtension: "high",
  executable: "high",
  directionMark: "high",
  replyMismatch: "review",
  senderUnclear: "review",
  ipLink: "review",
  internationalDomain: "review",
  activeDocument: "review",
  reportedFailure: "review",
} as const;

export type Rule = keyof typeof severity;
export type Finding = { rule: Rule; evidence: string };
export type Link = { host: string; labelHost?: string; protocol: string; login: boolean };
export type FileInfo = { name: string; type: string; bytes: number };
export type Auth = { server: string; spf: string; dkim: string; dmarc: string };
export type Report = {
  subject: string;
  from: string;
  replyTo: string[];
  links: Link[];
  files: FileInfo[];
  auth: Auth[];
  findings: Finding[];
};

export function verdict(report: Report) {
  if (report.findings.some((f) => severity[f.rule] === "high")) return "high";
  return report.findings.length ? "review" : "quiet";
}

// Keep all user-supplied strings out of the shareable summary.
export function summary(report: Report) {
  const counts = new Map<Rule, number>();
  for (const { rule } of report.findings) counts.set(rule, (counts.get(rule) ?? 0) + 1);
  return {
    format: "mailglass/v1",
    outcome: verdict(report),
    links: report.links.length,
    attachments: report.files.length,
    authenticationHeaders: report.auth.length,
    findings: Array.from(counts, ([rule, count]) => ({ rule, severity: severity[rule], count })),
  };
}

export type Failure = "size" | "single" | "invalid" | "complex" | "timeout" | "unsupported";
export type Result = { report: Report } | { error: Failure };
