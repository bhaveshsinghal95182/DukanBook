"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";

import {
  createSessionValue,
  safeEqual,
  SESSION_COOKIE,
  SESSION_MAX_AGE,
} from "@/lib/auth";

export type LoginState = { error: string };

const attempts = new Map<string, { count: number; resetAt: number }>();

async function clientKey(): Promise<string> {
  const requestHeaders = await headers();
  return (
    requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    requestHeaders.get("x-real-ip") ||
    "local"
  );
}

export async function loginAction(
  _previous: LoginState,
  formData: FormData,
): Promise<LoginState> {
  const expectedPin = process.env.APP_PIN;
  if (!expectedPin) {
    return {
      error: "Login is not set up yet. Add APP_PIN to the environment.",
    };
  }
  if (!process.env.SESSION_SECRET) {
    return {
      error: "Login is not set up yet. Add SESSION_SECRET to the environment.",
    };
  }

  const pin = String(formData.get("pin") ?? "").trim();
  if (!pin) return { error: "Enter your PIN." };
  if (pin.length > 32) return { error: "That PIN didn't work." };

  const key = await clientKey();
  const now = Date.now();
  const record = attempts.get(key);

  if (record && record.resetAt > now && record.count >= 8) {
    return { error: "Too many tries. Wait ten minutes." };
  }

  if (!safeEqual(pin, expectedPin)) {
    attempts.set(key, {
      count: (record && record.resetAt > now ? record.count : 0) + 1,
      resetAt: now + 10 * 60_000,
    });
    if (attempts.size > 500) {
      for (const [ip, entry] of attempts) {
        if (entry.resetAt < now) attempts.delete(ip);
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 600));
    return { error: "That PIN didn't work." };
  }

  attempts.delete(key);

  const store = await cookies();
  store.set(SESSION_COOKIE, createSessionValue(), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE,
  });

  redirect("/");
}

export async function logoutAction(): Promise<void> {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
  redirect("/login");
}
