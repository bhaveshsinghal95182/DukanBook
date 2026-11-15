import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

export const SESSION_COOKIE = "dukanbook_session";
export const SESSION_MAX_AGE = 60 * 60 * 24 * 30;

function sessionSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error("SESSION_SECRET must be at least 16 characters.");
  }
  return secret;
}

function sign(payload: string): string {
  // The PIN is part of the signing key, so changing APP_PIN invalidates
  // every existing session instead of leaving old cookies valid.
  const pin = process.env.APP_PIN ?? "";
  return createHmac("sha256", `${sessionSecret()}:${pin}`)
    .update(payload)
    .digest("base64url");
}

export function createSessionValue(): string {
  const expiresAt = Date.now() + SESSION_MAX_AGE * 1000;
  return `${expiresAt}.${sign(String(expiresAt))}`;
}

export async function getSession(): Promise<{ expiresAt: number } | null> {
  const value = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!value) return null;

  const [expiresRaw, signature] = value.split(".");
  if (!expiresRaw || !signature || !/^\d+$/.test(expiresRaw)) return null;

  const expiresAt = Number(expiresRaw);
  if (!Number.isFinite(expiresAt) || expiresAt < Date.now()) return null;

  const expected = Buffer.from(sign(expiresRaw));
  const provided = Buffer.from(signature);
  if (provided.length !== expected.length) return null;
  if (!timingSafeEqual(provided, expected)) return null;

  return { expiresAt };
}

export async function requireSession(): Promise<{ expiresAt: number }> {
  const session = await getSession();
  if (!session) redirect("/login");
  return session;
}

export function safeEqual(a: string, b: string): boolean {
  const aBuffer = Buffer.from(a);
  const bBuffer = Buffer.from(b);
  const length = Math.max(aBuffer.length, bBuffer.length);
  const aPadded = Buffer.alloc(length);
  const bPadded = Buffer.alloc(length);
  aBuffer.copy(aPadded);
  bBuffer.copy(bPadded);
  return timingSafeEqual(aPadded, bPadded) && aBuffer.length === bBuffer.length;
}
