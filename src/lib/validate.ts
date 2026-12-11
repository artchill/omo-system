import type { ErrorCode } from "./errors";

export const MIN_PASSWORD_LENGTH = 10;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function cleanEmail(raw: FormDataEntryValue | null): string {
  return String(raw ?? "").trim().toLowerCase();
}

export function cleanText(raw: FormDataEntryValue | null, max = 100): string {
  return String(raw ?? "").trim().slice(0, max);
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Keeps a YYYY-MM-DD that names a real day; anything else becomes "". */
export function cleanDate(raw: FormDataEntryValue | null): string {
  const value = String(raw ?? "").trim();
  if (!ISO_DATE_RE.test(value)) return "";
  // "2026-02-31" matches the shape but is not a day, and Date rolls it over
  // to 2026-03-03, so compare the round trip instead of trusting the parse.
  const parsed = new Date(`${value}T00:00:00Z`);
  return parsed.toISOString().slice(0, 10) === value ? value : "";
}

/** Returns an error code, or null when the input is fine. */
export function checkNewUser(input: {
  email: string;
  name: string;
  password: string;
}): ErrorCode | null {
  if (!EMAIL_RE.test(input.email) || input.email.length > 254) return "email";
  if (!input.name) return "name";
  if (input.password.length < MIN_PASSWORD_LENGTH) return "passwordShort";
  if (input.password.length > 200) return "passwordShort";
  return null;
}
