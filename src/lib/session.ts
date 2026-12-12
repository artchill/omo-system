import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { execute, queryOne } from "@/db";

const COOKIE = "omo_session";
const TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

/** Start a session for a user and set the cookie. */
export async function createSession(userId: number) {
  const token = randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + TTL_MS);
  await execute(
    "INSERT INTO sessions (id, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)",
    sha256(token),
    userId,
    expires.toISOString(),
    new Date().toISOString(),
  );

  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires,
  });
}

/** The user behind the current cookie, or null (missing / expired / disabled). */
export async function readSession() {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;

  const row = await queryOne(
    `SELECT u.id, u.email, u.name, u.role, u.locale
         FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.id = ? AND s.expires_at > ? AND u.active = 1`,
    sha256(token),
    new Date().toISOString(),
  );
  return (row as unknown as SessionUser | undefined) ?? null;
}

export type SessionUser = {
  id: number;
  email: string;
  name: string;
  role: "admin" | "sales" | "assistant";
  locale: "zh-Hant" | "en" | null;
};

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await execute("DELETE FROM sessions WHERE id = ?", sha256(token));
  jar.delete(COOKIE);
}

/** Sign a user out everywhere (used when disabling or resetting a password). */
export async function destroyAllSessionsFor(userId: number) {
  await execute("DELETE FROM sessions WHERE user_id = ?", userId);
}

/** Housekeeping: drop expired sessions and old failure records. */
export async function purgeExpired() {
  await execute("DELETE FROM sessions WHERE expires_at <= ?", new Date().toISOString());
  await execute(
    "DELETE FROM login_failures WHERE at <= ?",
    new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
  );
}
