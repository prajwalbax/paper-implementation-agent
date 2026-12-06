/*
 * Route tests: real handlers, real Postgres (a separate snap2sheet_test database, created and
 * migrated here), mock extractor. Skipped when Postgres isn't reachable.
 */
import { mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const ADMIN_URL = process.env.TEST_ADMIN_DATABASE_URL ?? "postgres://snap:snap@localhost:5433/postgres";
const TEST_DB = "snap2sheet_test";
const TEST_URL = ADMIN_URL.replace(/\/[^/]*$/, `/${TEST_DB}`);

async function dbAvailable() {
  const sql = postgres(ADMIN_URL, { max: 1, connect_timeout: 3, onnotice: () => {} });
  try {
    await sql`select 1`;
    const exists = await sql`select 1 from pg_database where datname = ${TEST_DB}`;
    if (!exists.length) await sql.unsafe(`create database ${TEST_DB}`);
    return true;
  } catch {
    return false;
  } finally {
    await sql.end();
  }
}
const available = await dbAvailable();

// Env must be set before the app modules read their config.
process.env.DATABASE_URL = TEST_URL;
process.env.EXTRACT_MOCK = "1";
process.env.UPLOADS_PER_DAY_ANON = "3";
process.env.MONTHLY_SPEND_CAP_USD = "1";
process.env.CRON_SECRET = "cron-secret-for-tests";
process.env.ALERT_WEBHOOK_URL = "https://alerts.example.test/hook";
process.env.IMAGE_DIR = await mkdtemp(path.join(os.tmpdir(), "s2s-images-"));

// In-memory cookie jar standing in for next/headers. `useVisitor` switches between browsers.
const jars = new Map<string, Map<string, string>>();
let current = "a";
vi.mock("next/headers", () => ({
  cookies: async () => {
    const jar = jars.get(current) ?? new Map<string, string>();
    jars.set(current, jar);
    return {
      get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
      set: (name: string, value: string) => void jar.set(name, value),
    };
  },
}));
const useVisitor = (name: string) => {
  current = name;
};

const ORIGIN = { origin: "http://localhost:3000", "x-forwarded-host": "localhost:3000" };
const SAMPLE = await readFile(path.join(process.cwd(), "eval", "samples", "synth-restaurant-cgst.jpg"));

function uploadRequest(file: Blob | null, headers: Record<string, string> = ORIGIN) {
  const form = new FormData();
  if (file) form.append("image", file, "receipt.jpg");
  return new Request("http://localhost:3000/api/receipts", { method: "POST", headers, body: form });
}
const jpeg = () => new Blob([new Uint8Array(SAMPLE)], { type: "image/jpeg" });
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const json = (body: unknown) => ({ method: "PATCH", headers: { ...ORIGIN, "Content-Type": "application/json" }, body: JSON.stringify(body) });

describe.skipIf(!available)("API routes (Postgres)", () => {
  let receipts: typeof import("@/app/api/receipts/route");
  let one: typeof import("@/app/api/receipts/[id]/route");
  let image: typeof import("@/app/api/receipts/[id]/image/route");
  let exportRoute: typeof import("@/app/api/export/route");
  let purge: typeof import("@/app/api/cron/purge/route");
  let sql: postgres.Sql;

  beforeAll(async () => {
    const { drizzle } = await import("drizzle-orm/postgres-js");
    const { migrate } = await import("drizzle-orm/postgres-js/migrator");
    sql = postgres(TEST_URL, { max: 2, onnotice: () => {} });
    await migrate(drizzle(sql), { migrationsFolder: path.join(process.cwd(), "drizzle") });
    receipts = await import("@/app/api/receipts/route");
    one = await import("@/app/api/receipts/[id]/route");
    image = await import("@/app/api/receipts/[id]/image/route");
    exportRoute = await import("@/app/api/export/route");
    purge = await import("@/app/api/cron/purge/route");
  });

  beforeEach(async () => {
    if (!TEST_URL.endsWith(`/${TEST_DB}`)) throw new Error("refusing to truncate a non-test database");
    await sql`truncate receipts, usage_daily, spend_monthly, visitors cascade`;
    jars.clear();
    useVisitor("a");
  });

  afterAll(async () => {
    await sql?.end();
  });

  async function upload() {
    const res = await receipts.POST(uploadRequest(jpeg()));
    expect(res.status).toBe(201);
    return (await res.json()).receipt as { id: string; flags: { code: string; severity: string }[]; data: Record<string, unknown> };
  }

  it("rejects cross-site, non-multipart, missing and non-image uploads", async () => {
    expect((await receipts.POST(uploadRequest(jpeg(), { origin: "https://evil.example", "x-forwarded-host": "localhost:3000" }))).status).toBe(403);
    const plain = new Request("http://localhost:3000/api/receipts", { method: "POST", headers: { ...ORIGIN, "Content-Type": "application/json" }, body: "{}" });
    expect((await receipts.POST(plain)).status).toBe(415);
    expect((await receipts.POST(uploadRequest(null))).status).toBe(400);
    const bad = await receipts.POST(uploadRequest(new Blob(["nope"], { type: "image/jpeg" })));
    expect(bad.status).toBe(400);
    expect((await bad.json()).error.code).toBe("bad_image");
  });

  it("uploads, extracts, validates, sets the visitor cookie and stores the image", async () => {
    const r = await upload();
    expect(r.data.vendor_name).toBe("Udupi Grand Restaurant");
    expect(r.flags.map((f) => f.code)).toEqual(expect.arrayContaining(["total_mismatch", "low_confidence"]));
    expect(jars.get("a")!.get("s2s_v")).toMatch(/^[0-9a-f-]{36}\./);
    const img = await image.GET(new Request("http://localhost/x"), ctx(r.id));
    expect(img.status).toBe(200);
    expect(img.headers.get("content-type")).toBe("image/jpeg");
  });

  it("keeps receipts private to their visitor", async () => {
    const r = await upload();
    expect((await one.GET(new Request("http://localhost/x"), ctx(r.id))).status).toBe(200);
    useVisitor("b");
    expect((await one.GET(new Request("http://localhost/x"), ctx(r.id))).status).toBe(404);
    expect((await image.GET(new Request("http://localhost/x"), ctx(r.id))).status).toBe(404);
    const list = await (await receipts.GET()).json();
    expect(list.receipts).toEqual([]);
  });

  it("re-validates edits, blocks confirm on errors, allows save anyway", async () => {
    const r = await upload();
    const url = `http://localhost:3000/api/receipts/${r.id}`;

    const blocked = await one.PATCH(new Request(url, json({ data: r.data, confirm: true })), ctx(r.id));
    expect(blocked.status).toBe(409);

    const fixed = await one.PATCH(new Request(url, json({ data: { ...r.data, total: "1770.00" } })), ctx(r.id));
    const fixedBody = await fixed.json();
    expect(fixed.status).toBe(200);
    // Rule flag gone, and the extraction-time "hard to read" flag cleared because the user edited the total.
    expect(fixedBody.receipt.flags).toEqual([]);

    const confirmed = await one.PATCH(new Request(url, json({ data: fixedBody.receipt.data, confirm: true })), ctx(r.id));
    expect((await confirmed.json()).receipt.status).toBe("confirmed");

    const r2 = await upload();
    const forced = await one.PATCH(new Request(`http://localhost:3000/api/receipts/${r2.id}`, json({ data: r2.data, confirm: true, force: true })), ctx(r2.id));
    expect((await forced.json()).receipt.status).toBe("confirmed");
  });

  it("rejects malformed edits with field issues", async () => {
    const r = await upload();
    const res = await one.PATCH(new Request(`http://localhost:3000/api/receipts/${r.id}`, json({ data: { ...r.data, total: "12,34" } })), ctx(r.id));
    expect(res.status).toBe(400);
    expect((await res.json()).issues[0].path).toBe("data.total");
  });

  it("exports confirmed receipts as CSV and XLSX", async () => {
    const r = await upload();
    await one.PATCH(new Request(`http://localhost:3000/api/receipts/${r.id}`, json({ data: { ...r.data, total: "1770.00" }, confirm: true })), ctx(r.id));
    await upload(); // a draft: excluded from the default export

    const csv = await exportRoute.GET(new Request("http://localhost:3000/api/export?format=csv"));
    expect(csv.headers.get("content-type")).toContain("text/csv");
    const lines = (await csv.text()).trim().split("\r\n");
    expect(lines).toHaveLength(2);
    expect(lines[1]).toContain("Udupi Grand Restaurant");
    expect(lines[1]).toContain("1770.00");

    const xlsx = await exportRoute.GET(new Request("http://localhost:3000/api/export?format=xlsx"));
    expect(xlsx.headers.get("content-disposition")).toMatch(/snap2sheet-\d{4}-\d{2}-\d{2}\.xlsx/);
    expect((await xlsx.arrayBuffer()).byteLength).toBeGreaterThan(1000);

    useVisitor("b");
    expect((await exportRoute.GET(new Request("http://localhost:3000/api/export?format=csv"))).status).toBe(404);
  });

  it("enforces the per-visitor daily limit", async () => {
    for (let i = 0; i < 3; i++) await upload();
    const res = await receipts.POST(uploadRequest(jpeg()));
    expect(res.status).toBe(429);
    useVisitor("b");
    await upload(); // other visitors unaffected
  });

  it("stops uploads at the monthly spend cap", async () => {
    const month = new Date().toISOString().slice(0, 7);
    await sql`insert into spend_monthly (month, cost_micros, extractions, alert_level) values (${month}, 1000000, 10, 100)`;
    const res = await receipts.POST(uploadRequest(jpeg()));
    expect(res.status).toBe(503);
  });

  it("alerts once at 80% and once at 100% of the cap", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("ok"));
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { recordSpend } = await import("@/lib/limits");
    await recordSpend(500_000); // 50%
    expect(fetchSpy).not.toHaveBeenCalled();
    await recordSpend(300_000); // 80%
    await recordSpend(100_000); // 90%: already alerted for 80
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(JSON.parse((fetchSpy.mock.calls[0][1] as RequestInit).body as string).event).toBe("spend_80");
    await recordSpend(200_000); // 110%
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(JSON.parse((fetchSpy.mock.calls[1][1] as RequestInit).body as string).event).toBe("spend_100");
    fetchSpy.mockRestore();
    errSpy.mockRestore();
  });

  it("deletes the image on request, then the whole receipt", async () => {
    const r = await upload();
    const del = (q = "") => new Request(`http://localhost:3000/api/receipts/${r.id}${q}`, { method: "DELETE", headers: ORIGIN });
    const afterImage = await (await one.DELETE(del("?what=image"), ctx(r.id))).json();
    expect(afterImage.receipt.hasImage).toBe(false);
    expect((await image.GET(new Request("http://localhost/x"), ctx(r.id))).status).toBe(404);
    expect((await one.DELETE(del(), ctx(r.id))).status).toBe(204);
    expect((await one.GET(new Request("http://localhost/x"), ctx(r.id))).status).toBe(404);
  });

  it("protects the purge cron and purges expired images", async () => {
    expect((await purge.GET(new Request("http://localhost/api/cron/purge"))).status).toBe(401);
    const r = await upload();
    await sql`update receipts set created_at = now() - interval '25 hours' where id = ${r.id}`;
    const res = await purge.GET(new Request("http://localhost/api/cron/purge", { headers: { authorization: "Bearer cron-secret-for-tests" } }));
    expect(await res.json()).toEqual({ purged: 1 });
    expect((await image.GET(new Request("http://localhost/x"), ctx(r.id))).status).toBe(404);
  });
});
