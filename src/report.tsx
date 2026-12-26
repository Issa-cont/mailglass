import { useState } from "preact/hooks";
import {
  ArrowRight,
  CircleCheck,
  CircleHelp,
  Download,
  File,
  FileWarning,
  Info,
  Link2,
  Mail,
  ShieldAlert,
  ShieldCheck,
  TriangleAlert,
  X,
} from "lucide-preact";
import { summary, verdict, severity, type Report, type Rule } from "./model.ts";
import type { Labels } from "./copy.ts";

const tabs = ["findings", "links", "files", "auth"] as const;
const icons: Record<Rule, typeof Mail> = {
  misleadingLink: Link2,
  embeddedLogin: Link2,
  doubleExtension: FileWarning,
  executable: FileWarning,
  directionMark: FileWarning,
  replyMismatch: Mail,
  senderUnclear: Mail,
  ipLink: Link2,
  internationalDomain: Link2,
  activeDocument: FileWarning,
  reportedFailure: ShieldAlert,
};

function download(report: Report) {
  const data = JSON.stringify(summary(report), null, 2) + "\n";
  const url = URL.createObjectURL(new Blob([data], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "mailglass.report.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

function Evidence({ text }: { text: string }) {
  const [a, b] = text.split(" → ");
  return (
    <code>
      {b && text === a + " → " + b ? (
        <>
          <bdi>{a}</bdi>
          <ArrowRight size={14} />
          <bdi>{b}</bdi>
        </>
      ) : (
        <bdi>{text}</bdi>
      )}
    </code>
  );
}

function Details({ tab, r, t }: { tab: (typeof tabs)[number]; r: Report; t: Labels }) {
  if (tab === "findings")
    return r.findings.length ? (
      <ul class="results">
        {r.findings.map(({ rule, evidence }, index) => {
          const Icon = icons[rule];
          return (
            <li key={index} class={severity[rule]}>
              <span class="tile">
                <Icon size={19} />
              </span>
              <div>
                <h3>
                  <span class="sr">{t[severity[rule]]}. </span>
                  {t.rules[rule][0]}
                </h3>
                <p>{t.rules[rule][1]}</p>
                <Evidence text={evidence} />
              </div>
            </li>
          );
        })}
      </ul>
    ) : (
      <div class="blank">
        <CircleCheck size={32} />
        <h3>{t.noFindings}</h3>
        <p>{t.caution}</p>
      </div>
    );

  return (
    <>
      <div class="hint">
        <Info size={16} />
        {tab === "files" ? t.fileHint : tab === "links" ? t.linkHint : t.authHint}
      </div>
      {!r[tab].length && (
        <p class="blank">{tab === "files" ? t.noFiles : tab === "links" ? t.noLinks : t.noAuth}</p>
      )}
      <ul class="results">
        {tab === "links" &&
          r.links.map((link, i) => (
            <li key={i}>
              <span class="tile">
                <Link2 size={19} />
              </span>
              <div>
                <h3>
                  <bdi>{link.host}</bdi>
                </h3>
                <p>
                  {link.protocol.toUpperCase()}{" "}
                  {link.labelHost && (
                    <>
                      {" "}
                      · {t.displayed} <bdi>{link.labelHost}</bdi>
                    </>
                  )}
                </p>
              </div>
            </li>
          ))}
        {tab === "files" &&
          r.files.map((file, i) => (
            <li key={i}>
              <span class="tile">
                <File size={19} />
              </span>
              <div>
                <h3>
                  <bdi>{file.name || t.unnamed}</bdi>
                </h3>
                <p>
                  <bdi>{file.type}</bdi> · {file.bytes} B
                </p>
              </div>
            </li>
          ))}
        {tab === "auth" &&
          r.auth.map((claim, i) => (
            <li key={i}>
              <span class="tile">
                <CircleHelp size={19} />
              </span>
              <div>
                <h3>
                  <bdi>{claim.server || t.unknown}</bdi>
                </h3>
                {(["spf", "dkim", "dmarc"] as const).map((method) => (
                  <code key={method}>
                    {method.toUpperCase()} · {claim[method] || "—"}
                  </code>
                ))}
              </div>
            </li>
          ))}
      </ul>
    </>
  );
}

type Props = { report: Report; t: Labels; example: boolean; clear: () => void };
export function ReportView({ report: r, t, example, clear }: Props) {
  const [tab, setTab] = useState<(typeof tabs)[number]>("findings");
  const level = verdict(r);
  const Icon = level === "high" ? ShieldAlert : level === "review" ? TriangleAlert : ShieldCheck;
  return (
    <>
      <div class="summary">
        <div class="actions">
          <span class={"badge " + level}>
            <Icon size={16} />
            {t[level]}
          </span>
          {example && <span class="sample-tag">{t.sample}</span>}
          <button class="export" title={t.exportHint} onClick={() => download(r)} aria-label={t.save}>
            <Download size={16} />
            <span>{t.save}</span>
          </button>
          <button class="close" onClick={clear} aria-label={t.clear} title={t.clear}>
            <X size={18} />
          </button>
        </div>
        <h2 aria-live="polite">
          <bdi>{r.subject || t.untitled}</bdi>
        </h2>
        <dl>
          <dt>{t.from}</dt>
          <dd>
            <bdi>{r.from || t.unknown}</bdi>
          </dd>
          {r.replyTo.length > 0 && (
            <>
              <dt>{t.reply}</dt>
              <dd>
                <bdi>{r.replyTo.join(", ")}</bdi>
              </dd>
            </>
          )}
        </dl>
      </div>
      <nav class="tabs">
        {tabs.map((k) => (
          <button key={k} aria-pressed={k === tab} onClick={() => setTab(k)}>
            {t[k]}
            <span>{r[k].length}</span>
          </button>
        ))}
      </nav>
      <Details tab={tab} r={r} t={t} />
    </>
  );
}
