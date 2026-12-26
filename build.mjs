import { build } from "esbuild";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";

async function bundle(entry, define = {}) {
  const { outputFiles } = await build({
    entryPoints: [entry],
    bundle: true,
    write: false,
    minify: true,
    target: "es2022",
    charset: "utf8",
    legalComments: "none",
    define,
    loader: { ".svg": "dataurl", ".woff2": "dataurl", ".eml": "text" },
  });
  return outputFiles[0].text;
}

const worker = await bundle("src/worker.ts");
const main = await bundle("src/main.tsx", { WORKER_CODE: JSON.stringify(worker) });
const css = await bundle("src/style.css");
function hash(value) {
  return "'sha256-" + createHash("sha256").update(value).digest("base64") + "'";
}
const policy = [
  "default-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "img-src data:",
  "font-src data:",
  "worker-src blob:",
  "script-src " + hash(main),
  "style-src " + hash(css),
].join("; ");

const notices = [];
for (const name of [
  "@fontsource-variable/manrope",
  "lucide-preact",
  "preact",
  "postal-mime",
  "parse5",
  "entities",
  "tldts",
  "tldts-core",
]) {
  const path = "node_modules/" + name + "/LICENSE" + (name === "postal-mime" ? ".txt" : "");
  notices.push(name + "\n" + (await readFile(path, "utf8")));
}
const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${policy}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="format-detection" content="email=no,telephone=no,address=no">
<title>Mailglass</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='9' fill='%234f50e8'/%3E%3Cpath d='M6 10h20v13H6zM6 10l10 8 10-8' stroke='white' stroke-width='2' fill='none'/%3E%3C/svg%3E">
<style>${css}</style>
</head>
<body>
<div id="app"></div>
<noscript>Turn on JavaScript to inspect messages locally.</noscript>
<script>${main}</script>
<!-- Third-party notices
${notices.join("\n\n").replaceAll("--", "- -")}
-->
</body>
</html>\n`;
await mkdir("dist", { recursive: true });
await writeFile("dist/index.html", html);
console.log("Built dist/index.html (" + Math.ceil(Buffer.byteLength(html) / 1024) + " KiB)");
