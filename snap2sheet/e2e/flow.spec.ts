import { expect, test } from "@playwright/test";
import path from "node:path";

// Server runs with EXTRACT_MOCK=1: every upload returns the fixture bill whose total is misread
// (1870 instead of 1770), so the review screen always has exactly one error to fix.
const SAMPLE = path.join(process.cwd(), "eval", "samples", "synth-restaurant-cgst.jpg");

test("photo → review → fix flagged total → confirm → download", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /snap a receipt/i })).toBeVisible();

  await page.getByTestId("file-input").setInputFiles(SAMPLE);
  await page.waitForURL(/\/r\/[0-9a-f-]{36}$/);

  await expect(page.getByRole("heading", { name: "Check the details" })).toBeVisible();
  await expect(page.getByTestId("flag-summary")).toContainText("1 to fix");
  await expect(page.getByAltText("Uploaded receipt")).toBeVisible();

  const total = page.getByLabel("Total", { exact: true });
  await expect(total).toHaveValue("1870.00");
  await expect(total).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByText(/but total says ₹1870.00/)).toBeVisible();

  await total.fill("1,770");
  await total.blur();
  await expect(page.getByTestId("flag-summary")).toContainText("Numbers add up");
  await expect(total).toHaveAttribute("aria-invalid", "false");

  await page.getByRole("button", { name: "Confirm and save" }).click();
  await expect(page.getByText(/Saved\. It's included/)).toBeVisible();

  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Excel" }).click();
  expect((await download).suggestedFilename()).toMatch(/^snap2sheet-\d{4}-\d{2}-\d{2}\.xlsx$/);

  await page.getByRole("link", { name: "← All receipts" }).click();
  await expect(page.getByText("Udupi Grand Restaurant")).toBeVisible();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: /Download Excel \(1\)/ })).toBeVisible();
});

test("confirm is blocked while errors remain, unless saving anyway", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("file-input").setInputFiles(SAMPLE);
  await page.waitForURL(/\/r\//);
  await page.getByRole("button", { name: "Confirm and save" }).click();
  await expect(page.getByRole("alert").filter({ hasText: /Fix the highlighted fields/ })).toBeVisible();
  await page.getByLabel("Save anyway").check();
  await page.getByRole("button", { name: "Confirm and save" }).click();
  await expect(page.getByText(/Saved\. It's included/)).toBeVisible();
});

test("rejects a file that isn't an image", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("file-input").setInputFiles({ name: "receipt.jpg", mimeType: "image/jpeg", buffer: Buffer.from("not really a jpeg") });
  await expect(page.getByRole("alert").filter({ hasText: "isn't an image" })).toBeVisible();
});

test("deleting a receipt removes it", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("file-input").setInputFiles(SAMPLE);
  await page.waitForURL(/\/r\//);
  const url = page.url();
  page.on("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await page.waitForURL((u) => u.pathname === "/");
  const res = await page.goto(url);
  expect(res?.status()).toBe(404);
});
