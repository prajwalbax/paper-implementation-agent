import { expect, test } from "@playwright/test";
import ExcelJS from "exceljs";
import { readFile } from "node:fs/promises";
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

  // Open the actual downloaded workbook and check what an accountant would see.
  const xlsxDownload = page.waitForEvent("download");
  await page.getByRole("link", { name: "Excel" }).click();
  const xlsx = await xlsxDownload;
  expect(xlsx.suggestedFilename()).toMatch(/^snap2sheet-\d{4}-\d{2}-\d{2}\.xlsx$/);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(await xlsx.path());
  const sheet = wb.getWorksheet("Receipts")!;
  const headers = (sheet.getRow(1).values as unknown[]).slice(1);
  expect(headers.slice(0, 4)).toEqual(["Date", "Vendor", "Vendor GSTIN", "Invoice No"]);
  const col = (name: string) => headers.indexOf(name) + 1;
  const row = sheet.getRow(2);
  expect(row.getCell(col("Vendor")).value).toBe("Udupi Grand Restaurant");
  expect(row.getCell(col("Date")).value).toEqual(new Date(Date.UTC(2026, 10, 20)));
  expect(row.getCell(col("Total")).value).toBe(1770);
  expect(row.getCell(col("CGST")).value).toBe(135);
  expect(row.getCell(col("Total")).numFmt).toContain("₹");
  expect(row.getCell(col("Open Issues")).value).toBeNull();
  const items = wb.getWorksheet("Line Items")!;
  expect(items.getRow(2).getCell(4).value).toBe("Masala Dosa");
  expect(items.getRow(3).getCell(4).value).toBe("Veg Thali");

  // And the CSV: UTF-8 BOM so Excel shows ₹ and Indian names correctly.
  const csvDownload = page.waitForEvent("download");
  await page.getByRole("link", { name: "CSV" }).click();
  const csv = await readFile(await (await csvDownload).path(), "utf8");
  expect(csv.charCodeAt(0)).toBe(0xfeff);
  expect(csv).toContain("2026-11-20,Udupi Grand Restaurant,27AAPFU0939F1ZV,UG/24-25/1042");
  expect(csv).toContain(",1770.00,");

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

test("a visitor without a receipt can try a sample", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("No receipt handy? Try a sample:")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Try the sample/ })).toHaveCount(3);
  await page.getByRole("button", { name: "Try the sample gst invoice" }).click();
  await page.waitForURL(/\/r\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name: "Check the details" })).toBeVisible();
  await expect(page.getByAltText("Uploaded receipt")).toBeVisible();
});
