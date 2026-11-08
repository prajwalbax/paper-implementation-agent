import { expect, test, type Page, type Route } from "@playwright/test";

const LONG =
  "Great question! Recursion is when a function calls itself to solve a smaller version of the same problem. " +
  "It is really important to always define a base case, otherwise the function will never stop and you get a stack overflow.";
const LONG_WORDS = LONG.split(/\s+/).length;

type MockReply = { status?: number; body: Record<string, unknown> };

/** Answers /api/shorten from a queue and records what the page sent. */
async function mockApi(page: Page, replies: MockReply[]) {
  const requests: Record<string, unknown>[] = [];
  await page.route("**/api/shorten", async (route: Route) => {
    requests.push(route.request().postDataJSON());
    const reply = replies.shift() ?? replies[replies.length - 1];
    await route.fulfill({ status: reply?.status ?? 200, json: reply?.body });
  });
  return requests;
}

const ok = (output: string, inWords = LONG_WORDS) => ({
  body: { ok: true, output, inWords, outWords: output.split(/\s+/).length },
});

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

test("paste, shorten and copy", async ({ page, context, browserName }) => {
  const requests = await mockApi(page, [ok("Recursion needs a base case or it overflows the stack.")]);

  const input = page.getByLabel("Your long text");
  await input.fill(LONG);
  await expect(page.getByText(`${LONG_WORDS} words ·`, { exact: false })).toBeVisible();

  await page.getByRole("button", { name: "Shorten it" }).click();
  const output = page.getByRole("region", { name: "In shorts" });
  await expect(output.getByText("Recursion needs a base case or it overflows the stack.")).toBeVisible();
  await expect(output.getByText(`${LONG_WORDS} → 10 words`)).toBeVisible();
  expect(requests[0]).toMatchObject({ text: LONG, preset: "m", regenerate: false });

  if (browserName === "chromium") {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await output.getByRole("button", { name: "Copy" }).click();
    await expect(output.getByRole("button", { name: "Copied!" })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      "Recursion needs a base case or it overflows the stack.",
    );
  }
});

test("size picker sends the chosen preset and regenerate flag", async ({ page }) => {
  const requests = await mockApi(page, [ok("Base case or overflow."), ok("Always add a base case.")]);
  await page.getByLabel("Your long text").fill(LONG);
  await page.getByText("S", { exact: true }).click();
  await expect(page.getByText("just the essentials")).toBeVisible();

  await page.getByRole("button", { name: "Shorten it" }).click();
  await expect(page.getByText("Base case or overflow.")).toBeVisible();
  await page.getByRole("button", { name: "Regenerate" }).click();
  await expect(page.getByText("Always add a base case.")).toBeVisible();

  expect(requests.map((r) => [r.preset, r.regenerate])).toEqual([
    ["s", false],
    ["s", true],
  ]);
});

test("blocks input that's too short or too long", async ({ page }) => {
  const shorten = page.getByRole("button", { name: "Shorten it" });
  await page.getByLabel("Your long text").fill("just a few words");
  await expect(page.getByText("Already in shorts 🩳")).toBeVisible();
  await expect(shorten).toBeDisabled();

  await page.getByLabel("Your long text").fill("word ".repeat(1300));
  await expect(page.getByText("Whoa, that's a novel. Trim it a little.")).toBeVisible();
  await expect(shorten).toBeDisabled();
});

test("shows a retry on provider errors and keeps the input", async ({ page }) => {
  await mockApi(page, [
    { status: 502, body: { ok: false, code: "PROVIDER", message: "Our scissors slipped. Try again?" } },
    ok("Recursion needs a base case."),
  ]);
  await page.getByLabel("Your long text").fill(LONG);
  await page.getByRole("button", { name: "Shorten it" }).click();

  await expect(page.getByRole("region", { name: "In shorts" }).getByRole("alert")).toContainText("Our scissors slipped");
  await expect(page.getByLabel("Your long text")).toHaveValue(LONG);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("Recursion needs a base case.")).toBeVisible();
});

test("shows the snack break when the daily quota is spent", async ({ page }) => {
  await mockApi(page, [
    { status: 503, body: { ok: false, code: "QUOTA", message: "We've hit today's free limit. Back soon!", retryAfter: 30000 } },
  ]);
  await page.getByLabel("Your long text").fill(LONG);
  await page.getByRole("button", { name: "Shorten it" }).click();
  await expect(page.getByText("Shortsman is on a snack break 🥪")).toBeVisible();
  await expect(page.getByRole("button", { name: "Shorten it" })).toBeDisabled();
});

test("example cards load text and size into the tool", async ({ page }) => {
  await page.getByRole("button", { name: "Try this one: For devs" }).click();
  await expect(page.getByLabel("Your long text")).toHaveValue(/git reset --soft HEAD~1/);
  await expect(page.getByRole("radio", { name: "Large: plus useful context" })).toBeChecked();
});

test("privacy page and skip link", async ({ page }) => {
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to content" });
  await expect(skip).toBeFocused();

  await page.getByRole("link", { name: "Privacy" }).first().click();
  await expect(page).toHaveURL(/\/privacy$/);
  await expect(page.getByRole("heading", { level: 1, name: "Privacy" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "What Groq does with it" })).toBeVisible();
});
