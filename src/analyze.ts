import PostalMime, { addressParser, type Header } from "postal-mime";
import { extractLinks, site } from "./links.ts";
import { MAX_BYTES, severity, type Auth, type Finding, type Result } from "./model.ts";

const bidi = /[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/u;
const executable = /\.(exe|msi|com|scr|pif|bat|cmd|vbs|js|jse|ps1|hta|lnk|jar|sh|dll|apk)$/i;
const documentSuffix = /\.(pdf|docx?|xlsx?|pptx?|jpe?g|png|txt|zip)$/i;

function display(value: string) {
  const clean = value.replace(/[\p{Cc}\p{Cf}]/gu, "�");
  // Preserve the extension even when the start of a long filename fills the row.
  return clean.length > 512 ? clean.slice(0, 447) + "…" + clean.slice(-64) : clean;
}

function domain(address: string) {
  const at = address.lastIndexOf("@");
  const raw = address.slice(at + 1);
  if (at < 1 || !raw || /[\s/@\\:#?%]/.test(raw)) return "";
  try {
    return new URL("https://" + raw).hostname.replace(/\.$/, "");
  } catch {
    return "";
  }
}

function mailboxes(headers: Header[], field: string) {
  return headers
    .filter((h) => h.key === field)
    .flatMap((h) => addressParser(h.value, { flatten: true }).map((m) => m.address ?? ""));
}

// These are unverified claims. Only read a method at the start of a result field.
function authClaims(value: string): Auth {
  const [server, ...fields] = value.split(";");
  function results(method: string) {
    const values = new Set<string>();
    for (const field of fields) {
      const match = /^\s*(spf|dkim|dmarc)\s*=\s*([a-z_-]{1,24})\b/i.exec(field);
      if (match?.[1]?.toLowerCase() === method) values.add(match[2]!.toLowerCase());
    }
    return [...values].join(", ");
  }
  return {
    server: display(server!.trim()),
    spf: results("spf"),
    dkim: results("dkim"),
    dmarc: results("dmarc"),
  };
}

export async function analyze(input: string | ArrayBuffer): Promise<Result> {
  const size = typeof input === "string" ? new TextEncoder().encode(input).length : input.byteLength;
  if (size > MAX_BYTES) return { error: "size" };
  try {
    const mail = await PostalMime.parse(input, {
      forceRfc822Attachments: true,
      maxNestingDepth: 24,
      maxHeadersSize: 262144,
      maxPartCount: 256,
    });
    const { headers } = mail;
    if (
      !headers.some((h) =>
        ["from", "to", "subject", "date", "message-id", "received", "reply-to"].includes(h.key),
      )
    )
      return { error: "invalid" };
    const findings: Finding[] = [];
    const senders = mailboxes(headers, "from");
    const replies = mailboxes(headers, "reply-to");
    if (senders.length + replies.length > 100) return { error: "complex" };
    const sender = domain(senders[0] ?? "");
    if (senders.length !== 1 || !sender || headers.filter((h) => h.key === "from").length !== 1) {
      findings.push({ rule: "senderUnclear", evidence: "From" });
    } else {
      for (const reply of new Set(replies.map(domain))) {
        if (reply && site(reply) !== site(sender)) {
          findings.push({ rule: "replyMismatch", evidence: sender + " → " + reply });
        }
      }
    }

    const links = extractLinks(mail.html, mail.text);
    for (const { host, labelHost, login } of links) {
      if (labelHost && site(host) !== site(labelHost))
        findings.push({ rule: "misleadingLink", evidence: labelHost + " → " + host });
      if (login) findings.push({ rule: "embeddedLogin", evidence: host });
      if (/^\d+\.\d+\.\d+\.\d+$|^\[/.test(host)) findings.push({ rule: "ipLink", evidence: host });
      if (/(^|\.)xn--/.test(host)) findings.push({ rule: "internationalDomain", evidence: host });
    }

    const files = mail.attachments.map((part) => {
      const raw = part.filename ?? "";
      const name = display(raw);
      let path = raw.replace(/[\p{Cf}\p{Cc}]/gu, "").trimEnd();
      while (path.endsWith(".")) path = path.slice(0, -1);
      if (bidi.test(raw)) findings.push({ rule: "directionMark", evidence: name });
      if (executable.test(path)) {
        const disguised = documentSuffix.test(path.slice(0, path.lastIndexOf(".")));
        findings.push({ rule: disguised ? "doubleExtension" : "executable", evidence: name });
      } else if (/\.(docm|xlsm|pptm|html?|svg)$/i.test(path)) {
        findings.push({ rule: "activeDocument", evidence: name });
      }
      const bytes = typeof part.content === "string" ? part.content.length : part.content.byteLength;
      return { name, bytes, type: display(part.mimeType) };
    });

    const auth = headers
      .filter((h) => h.key === "authentication-results")
      .map((h) => authClaims(h.value));
    for (const header of auth) {
      for (const method of ["spf", "dkim", "dmarc"] as const) {
        if (header[method].split(", ").includes("fail"))
          findings.push({ rule: "reportedFailure", evidence: method.toUpperCase() + " = fail" });
      }
    }

    findings.sort((a, b) => Number(severity[b.rule] === "high") - Number(severity[a.rule] === "high"));
    return {
      report: {
        subject: display(mail.subject ?? ""),
        from: display(senders.join(", ")),
        replyTo: replies.map(display),
        links,
        files,
        auth,
        findings,
      },
    };
  } catch (error) {
    if (
      error instanceof RangeError ||
      (error instanceof Error && "code" in error && String(error.code).startsWith("EMAX"))
    )
      return { error: "complex" };
    return { error: "invalid" };
  }
}
