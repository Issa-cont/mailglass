# Mailglass

Mailglass checks an email for signs of phishing in your browser. Drop in an `.eml` file or paste the original message, including headers. You can inspect the domains and attachment names without opening a link or sending the message to a third party.

![Mailglass showing three findings for a fictional interview invitation](docs/mailglass.png)

## Try it

[Download Mailglass.html](https://github.com/Issa-cont/mailglass/releases/latest/download/Mailglass.html) and open it in a recent browser. The page includes the parser, two sample messages, icons and fonts. You can switch between English and Russian in the top bar.

Start with **Interview invitation**. The calendar link says `northstar.example`, but its destination is `meetings-portal.example`. A reply would go to a third domain. The file named `Interview.pdf.exe` contains only a short line of sample text. Mailglass flags the name without trying to run the file.

Then switch to **Library reminder**. The reply address is on a subdomain of the library's domain. That alone doesn't trigger a warning.

### Try a different reply address

Paste this fictional email into Mailglass. Keep the blank line between the headers and the message body.

```text
From: Library <desk@library.example>
Reply-To: renewals@other.example
Subject: Book renewal

Please reply to renew your book.
```

Expect **Needs review** with the rule `replyMismatch`. A reply would go to `other.example`. Change only the reply address to `renewals@library.example` and run the check again. The warning should disappear.

## Build from source

Use Node.js 24 and npm. The build writes a single file to `dist/index.html`.

```sh
npm ci
npm run build
```

If your browser blocks local files, serve just the build directory and open [localhost](http://127.0.0.1:3000).

```sh
python3 -m http.server 3000 --bind 127.0.0.1 --directory dist
```

The [Checks workflow](.github/workflows/checks.yml) saves the tested HTML as an artifact named `mailglass`. Pushing a version tag such as `v1.0.0` publishes that same file to GitHub Releases.

## Reading the results

| Result | What triggered it |
| --- | --- |
| High risk | A misleading link label, login details embedded in a URL, an executable extension or a direction control in a filename |
| Needs review | A sender or reply discrepancy, a link to an IP or internationalized domain, a potentially active document, or a reported authentication failure |
| No flags | None of the checks matched. A dangerous message can still pass these checks. |

The highest severity wins. A legitimate mailing list may use a separate reply domain. A tracking service may rewrite links. Confirm unexpected requests through a contact method you already trust.

### Quick triage checklist

1. Check the sender, reply-to address and link destinations for unexpected domains.
2. Don't open suspicious attachments or follow links from the message; verify urgent requests through a separate, trusted channel.
3. Record the relevant rule IDs and severity with the JSON export. Keep the original message in an approved location if it is needed for incident reporting.
4. Treat a result of **No flags** as a lack of detected indicators, not proof that the message is safe.

### Read the exported JSON

After analyzing the fictional book renewal email above (with the mismatched reply address), use **Export JSON**. The summary should look like this:

```json
{
  "format": "mailglass/v1",
  "outcome": "review",
  "links": 0,
  "attachments": 0,
  "authenticationHeaders": 0,
  "findings": [
    { "rule": "replyMismatch", "severity": "review", "count": 1 }
  ]
}
```

The outcome values `high`, `review` and `quiet` correspond to the three results in the table above. The `count` field is the number of findings for that particular rule. Use `format` to check compatibility before importing summaries into another tool. The export is useful for recording indicators without including the original email, but it is not a substitute for preserving evidence in an authorized incident-response system.

## How it works

- A temporary [Web Worker](src/worker.ts) parses the message with PostalMime. It stops after eight seconds. The input limit is 5 MiB.
- [Link extraction](src/links.ts) uses parse5 to read HTML as a tree of plain objects. The email never becomes part of the page. The parser checks HTTP(S) links in plain text and anchor destinations in HTML. It compares a label only when the label itself looks like an address.
- [The rules](src/analyze.ts) compare registrable domains using the Public Suffix List, including private suffixes. That keeps different sites on `github.io` separate while grouping subdomains of `example.co.uk`.
- [Export JSON](src/model.ts) writes a summary with rule IDs, severities and counts. It omits subjects, addresses, domains, filenames and message content. The on-screen report **does** contain personal data, so check screenshots before sharing.

Mailglass doesn't save a message history. A content security policy blocks network requests. The app reads claims from `Authentication-Results` headers, which can be forged. It doesn't independently verify SPF, DKIM or DMARC, scan file contents, unpack archives, inspect forwarded message attachments or follow redirects.

## Tests

```sh
npm run check
npm test
npm run build
npx playwright install chromium
npm run test:browser
```

The [unit tests](tests/analyze.test.ts) cover MIME decoding, domain boundaries, filename handling and the summary format. The [browser tests](tests/offline.spec.ts) run with networking disabled. They check file input, drag and drop, pasted HTML, export, error recovery and a narrow viewport. Set `INLINE_FIXTURE=1` to load the built HTML as test content if local file navigation is restricted. Set `CHROMIUM_PATH` to use an installed Chromium executable.

Both [sample messages](examples) are fictional. Keep real emails out of the repository.
