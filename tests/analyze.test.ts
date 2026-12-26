import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { analyze } from "../src/analyze.ts";
import { MAX_BYTES, summary, verdict } from "../src/model.ts";

async function report(input: string | ArrayBuffer) {
  const result = await analyze(input);
  assert.ok("report" in result, JSON.stringify(result));
  return result.report;
}
const fixture = (name: string) =>
  readFile(new URL("../examples/" + name + ".eml", import.meta.url), "utf8");
const sender = "From: Team <team@example.org>\r\n";
const html = (body: string) => sender + "Content-Type: text/html; charset=utf-8\r\n\r\n" + body;

test("the interview sample identifies three specific issues in order of severity", async () => {
  const r = await report(new TextEncoder().encode(await fixture("interview")).buffer);
  assert.deepEqual(
    r.findings.map((f) => f.rule),
    ["misleadingLink", "doubleExtension", "replyMismatch"],
  );
  assert.equal(r.files[0]?.bytes, 17);
  assert.equal(r.links.length, 2);
  assert.equal(verdict(r), "high");
});

test("a library subdomain and a plain text link raise no flags", async () => {
  const r = await report(await fixture("library"));
  assert.equal(verdict(r), "quiet");
  assert.equal(r.links[0]?.host, "library.example");
  assert.equal(r.auth[0]?.dkim, "pass");
});

test("registrable domains account for both co.uk and private hosting suffixes", async () => {
  const r = await report(
    html(`
  <a href="https://a.github.io">b.github.io</a>
  <a href="https://account.example.co.uk">example.co.uk</a>
  <a href="//different.co.uk">example.co.uk</a>`),
  );
  assert.deepEqual(
    r.findings.map((f) => f.evidence),
    ["b.github.io → a.github.io", "example.co.uk → different.co.uk"],
  );
});

test("reads nested HTML labels and quoted-printable URLs without returning the path or query", async () => {
  const r = await report(
    sender +
      "Content-Type: text/html\r\nContent-Transfer-Encoding: quoted-printable\r\n\r\n" +
      '<a href=3D"https://OTHER.example./private?token=3Dsecret"><b>https://a.</b>example</a>',
  );
  assert.equal(r.findings[0]?.evidence, "a.example → other.example");
  assert.doesNotMatch(JSON.stringify(r), /private|secret/);
});

test("credentials, inline images and non-web schemes are not returned", async () => {
  const r = await report(
    html(
      '<img src="https://track.example/pixel"><a href="mailto:a@example.org">Hi</a><a href="https://test:private@site.example/">OK</a>',
    ),
  );
  assert.equal(r.links.length, 1);
  assert.equal(r.findings[0]?.rule, "embeddedLogin");
  assert.doesNotMatch(JSON.stringify(r), /private|track\.example/);
});

test("both kinds of IP addresses and Unicode hosts are shown for review", async () => {
  const r = await report(
    sender +
      "Content-Type: text/plain; charset=utf-8\r\n\r\nhttps://192.0.2.1 https://[2001:db8::1] https://bücher.example",
  );
  assert.deepEqual(
    r.findings.map((f) => f.rule),
    ["ipLink", "ipLink", "internationalDomain"],
  );
  assert.equal(verdict(r), "review");
});

test("doesn't select a sender from duplicate From headers", async () => {
  const r = await report(sender + sender + "\r\nHello");
  assert.equal(r.findings[0]?.rule, "senderUnclear");
});

test("compares every reply address, including groups and multiple header lines", async () => {
  const r = await report(
    sender + "Reply-To: info@shop.example.org\r\nReply-To: Group: help@elsewhere.example;\r\n\r\nHello",
  );
  assert.deepEqual(r.findings, [
    { rule: "replyMismatch", evidence: "example.org → elsewhere.example" },
  ]);
});

test("authentication results are separate claims, pass never cancels another failure", async () => {
  const r = await report(
    sender +
      "Authentication-Results: mx.example; spf=pass;\r\n dkim=fail; dkim=pass\r\nAuthentication-Results: another.example; dmarc=pass\r\n\r\nHello",
  );
  assert.equal(r.auth.length, 2);
  assert.equal(r.auth[0]?.dkim, "fail, pass");
  assert.equal(r.findings[0]?.evidence, "DKIM = fail");
});

test("decodes and neutralizes directional formatting in an encoded name", async () => {
  const r = await report(
    sender +
      "Content-Type: application/octet-stream\r\nContent-Disposition: attachment; filename*=UTF-8''note%E2%80%AE.scr\r\n\r\nExample",
  );
  assert.deepEqual(
    r.findings.map((f) => f.rule),
    ["directionMark", "executable"],
  );
  assert.doesNotMatch(JSON.stringify(r), /\u202e/);
});

test("active document extension is case insensitive", async () => {
  const r = await report(
    sender +
      'Content-Type: application/octet-stream\r\nContent-Disposition: attachment; filename="note.XLSM"\r\n\r\nExample',
  );
  assert.equal(r.findings[0]?.rule, "activeDocument");
});

test("the exported summary uses rule IDs and counts only", async () => {
  const r = await report(await fixture("interview"));
  assert.deepEqual(summary(r), {
    format: "mailglass/v1",
    outcome: "high",
    links: 2,
    attachments: 1,
    authenticationHeaders: 1,
    findings: [
      { rule: "misleadingLink", severity: "high", count: 1 },
      { rule: "doubleExtension", severity: "high", count: 1 },
      { rule: "replyMismatch", severity: "review", count: 1 },
    ],
  });
});

test("a random fragment cannot turn into a quiet report", async () => {
  assert.deepEqual(await analyze("Here's a sentence!"), { error: "invalid" });
  assert.deepEqual(await analyze(""), { error: "invalid" });
});

test("bounds file bytes, UTF-8 paste bytes and link count", async () => {
  assert.deepEqual(await analyze(new ArrayBuffer(MAX_BYTES + 1)), { error: "size" });
  assert.deepEqual(await analyze("🙂".repeat(MAX_BYTES / 4 + 1)), { error: "size" });
  assert.deepEqual(await analyze(sender + "\r\n" + "https://example.org ".repeat(201)), {
    error: "complex",
  });
});

test("a very long filename cannot push its final extension out of the report", async () => {
  const r = await report(
    sender +
      'Content-Type: application/octet-stream\r\nContent-Disposition: attachment; filename="' +
      "n".repeat(550) +
      '.pdf.exe"\r\n\r\nExample',
  );
  assert.match(r.files[0]!.name, /….*\.pdf\.exe$/);
  assert.equal(r.findings[0]?.rule, "doubleExtension");
});

test("rejects excessive reply lists instead of rendering an incomplete report", async () => {
  const to = Array.from({ length: 101 }, (_, i) => "info" + i + "@example.org").join(", ");
  assert.deepEqual(await analyze(sender + "Reply-To: " + to + "\r\n\r\nHello"), { error: "complex" });
});
