import "server-only";
import { execute, queryOne } from "@/db";

const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 5;

export async function tooManyFailures(email: string): Promise<boolean> {
  const since = new Date(Date.now() - WINDOW_MS).toISOString();
  const row = (await queryOne(
    "SELECT COUNT(*)::integer AS n FROM login_failures WHERE lower(email) = lower(?) AND at > ?",
    email,
    since,
  )) as { n: number } | undefined;
  return Number(row?.n ?? 0) >= MAX_FAILURES;
}

export async function recordFailure(email: string) {
  await execute(
    "INSERT INTO login_failures (email, at) VALUES (?, ?)",
    email,
    new Date().toISOString(),
  );
}

export async function clearFailures(email: string) {
  await execute("DELETE FROM login_failures WHERE lower(email) = lower(?)", email);
}
