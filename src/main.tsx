import { render } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import {
  ArrowUpFromLine,
  BookOpen,
  BriefcaseBusiness,
  ChevronRight,
  CircleHelp,
  ClipboardPaste,
  FileSearch,
  LockKeyhole,
  Mail,
  ShieldCheck,
  TriangleAlert,
  X,
} from "lucide-preact";
import { MAX_BYTES, type Result } from "./model.ts";
import { copy, type Lang } from "./copy.ts";
import { ReportView } from "./report.tsx";
import art from "./envelope.svg";
import interview from "../examples/interview.eml";
import library from "../examples/library.eml";

const samples = { interview, library };
type Sample = keyof typeof samples;

function inspect(input: string | File, done: (result: Result) => void) {
  if ((typeof input === "string" ? input.length : input.size) > MAX_BYTES) {
    done({ error: "size" });
    return;
  }
  const url = URL.createObjectURL(new Blob([WORKER_CODE], { type: "text/javascript" }));
  try {
    const worker = new Worker(url);
    const timer = window.setTimeout(() => finish({ error: "timeout" }), 8000);
    function stop() {
      clearTimeout(timer);
      worker.terminate();
      URL.revokeObjectURL(url);
    }
    function finish(result: Result) {
      stop();
      done(result);
    }
    worker.onerror = () => finish({ error: "unsupported" });
    worker.onmessage = (event: MessageEvent<Result>) => finish(event.data);
    worker.postMessage(input);
    return stop;
  } catch {
    URL.revokeObjectURL(url);
    done({ error: "unsupported" });
  }
}

function App() {
  const [lang, setLang] = useState<Lang>(navigator.language.startsWith("ru") ? "ru" : "en");
  const [sample, setSample] = useState<Sample>();
  const [result, setResult] = useState<Result>();
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const [modal, setModal] = useState<"raw" | "help">();
  const fileInput = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const output = useRef<HTMLElement>(null);
  const cancel = useRef<(() => void) | undefined>(undefined);
  const t = copy[lang];

  function start(input: string | File, example?: Sample, scroll = true) {
    cancel.current?.();
    setBusy(true);
    setResult(undefined);
    setSample(example);
    cancel.current = inspect(input, (value) => {
      setResult(value);
      setBusy(false);
      if (scroll && window.matchMedia("(max-width: 860px)").matches)
        requestAnimationFrame(() => output.current?.scrollIntoView({ block: "start" }));
    });
  }
  function load(files: FileList | null) {
    if (!files?.length) return;
    if (files.length > 1) {
      cancel.current?.();
      setBusy(false);
      setSample(undefined);
      setResult({ error: "single" });
      return;
    }
    start(files[0]!);
  }
  useEffect(() => {
    start(interview, "interview", false);
    return () => cancel.current?.();
  }, []);
  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = "Mailglass · " + t.title;
  }, [lang]);
  useEffect(() => {
    if (modal) dialog.current?.showModal();
  }, [modal]);

  return (
    <div
      class="app"
      onDragOver={(e) => {
        e.preventDefault();
        if (!modal) setDrag(true);
      }}
      onDragLeave={(e) => {
        if (!e.relatedTarget) setDrag(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        if (!modal) load(e.dataTransfer?.files ?? null);
      }}
    >
      <header>
        <div class="wrap header">
          <div class="brand">
            <span class="mark">
              <Mail size={24} strokeWidth={2.25} />
              <i />
            </span>
            Mailglass
          </div>
          <div class="offline">
            <ShieldCheck size={16} />
            {t.local}
          </div>
          <button class="help" aria-label={t.help} onClick={() => setModal("help")}>
            <CircleHelp size={17} />
            <span>{t.help}</span>
          </button>
          <div class="languages">
            {(["en", "ru"] as const).map((l) => (
              <button key={l} aria-pressed={lang === l} onClick={() => setLang(l)}>
                {l.toUpperCase()}
              </button>
            ))}
          </div>
        </div>
      </header>
      <main class="wrap">
        <h1>{t.title}</h1>
        <p class="lead">{t.lead}</p>
        <div class="grid">
          <aside>
            <div class={"card input" + (drag ? " drag" : "")}>
              <input
                type="file"
                ref={fileInput}
                hidden
                accept=".eml,message/rfc822"
                onChange={(e) => {
                  load(e.currentTarget.files);
                  e.currentTarget.value = "";
                }}
              />
              <button class="zone" aria-label={t.open} onClick={() => fileInput.current?.click()}>
                <img src={art} alt="" draggable={false} />
                <strong>{t.drop}</strong>
                <span>{t.limit}</span>
                <span class="primary">
                  <ArrowUpFromLine size={17} />
                  {t.open}
                </span>
              </button>
              <button class="paste" onClick={() => setModal("raw")}>
                <ClipboardPaste size={17} />
                {t.paste}
              </button>
            </div>
            <section class="samples">
              <h2>{t.examples}</h2>
              {(["interview", "library"] as const).map((key) => {
                const Icon = key === "interview" ? BriefcaseBusiness : BookOpen;
                return (
                  <button
                    key={key}
                    aria-pressed={key === sample}
                    onClick={() => start(samples[key], key)}
                  >
                    <Icon size={19} />
                    {t[key]}
                    <ChevronRight size={17} />
                  </button>
                );
              })}
            </section>
          </aside>
          <section ref={output} class="card output" aria-busy={busy}>
            {result && "report" in result ? (
              <ReportView
                report={result.report}
                t={t}
                example={!!sample}
                clear={() => {
                  setSample(undefined);
                  setResult(undefined);
                }}
              />
            ) : (
              <div role="status" class="blank">
                {result ? (
                  <>
                    <TriangleAlert size={32} />
                    <h3>{t.error}</h3>
                    <p>{t[result.error]}</p>
                  </>
                ) : (
                  <>
                    <FileSearch size={34} />
                    <h3>{busy ? t.working : t.empty}</h3>
                    {!busy && <p>{t.pick}</p>}
                  </>
                )}
              </div>
            )}
          </section>
        </div>
        <footer>
          <LockKeyhole size={15} />
          {t.privacy} {t.exportHint}
        </footer>
      </main>
      {modal && (
        <dialog ref={dialog} aria-labelledby="dialog-heading" onClose={() => setModal(undefined)}>
          <button class="close" aria-label={t.close} onClick={() => dialog.current?.close()}>
            <X size={20} />
          </button>
          <h2 id="dialog-heading">{t[modal]}</h2>
          {modal === "raw" ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const raw = new FormData(e.currentTarget).get("raw");
                dialog.current?.close();
                if (typeof raw === "string") start(raw);
              }}
            >
              <p>{t.rawHint}</p>
              <textarea
                name="raw"
                required
                spellcheck={false}
                autoComplete="off"
                autoFocus
                aria-label={t.raw}
                placeholder={"From: name@example.org\nSubject: ...\n\n..."}
              />
              <div class="buttons">
                <button type="button" onClick={() => dialog.current?.close()}>
                  {t.cancel}
                </button>
                <button class="primary" type="submit">
                  {t.start}
                </button>
              </div>
            </form>
          ) : (
            <>
              <p>{t.how}</p>
              <p>{t.safety}</p>
              <p>{t.limits}</p>
              <p>{t.exportHint}</p>
            </>
          )}
        </dialog>
      )}
    </div>
  );
}
render(<App />, document.getElementById("app")!);
