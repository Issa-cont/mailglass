import { test, expect } from "@playwright/test";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { readFile } from "node:fs/promises";

const pageUrl = pathToFileURL(resolve("dist/index.html")).href;
test.beforeEach(async ({ context, page }) => {
  await context.setOffline(true);
  if (process.env.INLINE_FIXTURE) await page.setContent(await readFile("dist/index.html", "utf8"));
  else await page.goto(pageUrl);
  await expect(page.getByText("High risk", { exact: true })).toBeVisible();
});

test("switches examples and reads attachment metadata and server claims", async ({ page }) => {
  await page.getByRole("button", { name: "Attachments 1" }).click();
  await expect(page.getByText(/17 B/)).toBeVisible();
  await page.getByRole("button", { name: "Library reminder" }).click();
  await expect(page.getByText("No rules matched")).toBeVisible();
  await page.getByRole("button", { name: "Authentication 1" }).click();
  await expect(page.getByText("DKIM · pass")).toBeVisible();
  await page.getByRole("button", { name: "Clear report" }).click();
  await expect(page.getByText("Ready to inspect")).toBeVisible();
  await expect(page.getByText("notices@library.example")).toHaveCount(0);
});

test("keeps external images, scripts and links out of the document and network", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (req) => {
    if (/^https?:/.test(req.url())) requests.push(req.url());
  });
  await page.getByRole("button", { name: "Paste source" }).click();
  await page
    .getByRole("textbox")
    .fill(
      'From: user@example.org\nSubject: <b>test</b>\nContent-Type: text/html\n\n<img src="https://image.example/pixel"><script>document.title="changed"</script><a href="https://go.example/path">https://test.example</a>',
    );
  await page.getByRole("button", { name: "Inspect email" }).click();
  await expect(page.getByText("<b>test</b>")).toBeVisible();
  await page.getByRole("button", { name: "Links 1" }).click();
  await expect(page.getByText("go.example")).toBeVisible();
  await expect(page.locator("a, img[src^=http], .output b")).toHaveCount(0);
  await expect(page).toHaveTitle(/Mailglass/);
  expect(requests).toEqual([]);
});

test("reads a local file and exports a summary without message data", async ({ page }) => {
  await page.locator("input[type=file]").setInputFiles("examples/library.eml");
  await expect(page.getByText("No rules matched")).toBeVisible();
  await expect(page.getByText("Sample", { exact: true })).toHaveCount(0);
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export JSON" }).click();
  const file = await pending;
  const content = await readFile(await file.path(), "utf8");
  expect(JSON.parse(content).outcome).toBe("quiet");
  expect(content).not.toMatch(/library|example|@/i);
});

test("invalid input replaces the sample, then a dropped file recovers", async ({ page }) => {
  await page
    .locator("input[type=file]")
    .setInputFiles({ name: "empty.eml", mimeType: "message/rfc822", buffer: Buffer.alloc(0) });
  await expect(page.getByText(/Couldn’t inspect/)).toBeVisible();
  const transfer = await page.evaluateHandle(() => {
    const data = new DataTransfer();
    data.items.add(
      new File(["From: hello@example.org\nSubject: Dropped message\n\nHello"], "message.eml"),
    );
    return data;
  });
  await page.locator(".zone").dispatchEvent("drop", { dataTransfer: transfer });
  await expect(page.getByText("Dropped message")).toBeVisible();
});

test("small viewports support Russian and long unbroken text", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.getByRole("button", { name: "RU" }).click();
  await expect(page.getByText("Высокий риск", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Вставить текст" }).click();
  await page
    .getByRole("textbox")
    .fill("From: a@example.org\nSubject: " + "a".repeat(400) + "\n\nHello");
  await page.getByRole("button", { name: "Проверить", exact: true }).click();
  await expect(page.getByText("Правила не сработали")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test("rejects a large file before parsing and accepts the next message", async ({ page }) => {
  await page.locator("input[type=file]").setInputFiles({
    name: "large.eml",
    mimeType: "message/rfc822",
    buffer: Buffer.alloc(5 * 1024 * 1024 + 1),
  });
  await expect(page.getByText("Choose a message no larger than 5 MiB.")).toBeVisible();
  await page.getByRole("button", { name: "Interview invitation" }).click();
  await expect(page.getByText("High risk", { exact: true })).toBeVisible();
});
