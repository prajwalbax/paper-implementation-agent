import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { getServerConfig } from "./config";
import { getDb, schema } from "./db";

/*
 * Anonymous visitor identity for the no-login free try: a random UUID in an httpOnly cookie,
 * HMAC-signed so it can't be swapped for someone else's id. Accounts (later) attach a user_id.
 */
export const VISITOR_COOKIE = "s2s_v";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function sign(id: string, secret: string) {
  return createHmac("sha256", secret).update(id).digest("base64url");
}

export function encodeVisitor(id: string, secret: string) {
  return `${id}.${sign(id, secret)}`;
}

export function decodeVisitor(value: string | undefined, secret: string): string | null {
  if (!value) return null;
  const [id, sig] = value.split(".");
  if (!id || !sig || !UUID_RE.test(id)) return null;
  const expected = Buffer.from(sign(id, secret));
  const got = Buffer.from(sig);
  return expected.length === got.length && timingSafeEqual(expected, got) ? id : null;
}

/** Read-only: for server components and GET handlers. */
export async function getVisitorId(): Promise<string | null> {
  const jar = await cookies();
  return decodeVisitor(jar.get(VISITOR_COOKIE)?.value, getServerConfig().SESSION_SECRET);
}

/** Route handlers only (sets a cookie). */
export async function getOrCreateVisitorId(): Promise<string> {
  const existing = await getVisitorId();
  const id = existing ?? crypto.randomUUID();
  await getDb().insert(schema.visitors).values({ id }).onConflictDoNothing();
  if (!existing) {
    const jar = await cookies();
    jar.set(VISITOR_COOKIE, encodeVisitor(id, getServerConfig().SESSION_SECRET), {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production" && process.env.E2E !== "1",
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
    });
  }
  return id;
}
