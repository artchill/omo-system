"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { updateUserLocale } from "@/db/users";
import { isLocale, LOCALE_COOKIE } from "@/i18n/config";
import { getCurrentUser } from "@/lib/auth";
import { isTheme, THEME_COOKIE } from "@/domain/theme";

/**
 * Remember the visitor's language and re-render the page in it.
 * The value comes from the browser, so it is checked against the allow-list.
 * Signed-in users also get it saved to their profile.
 */
export async function setLocale(value: string): Promise<{ ok: boolean }> {
  if (!isLocale(value)) return { ok: false };

  (await cookies()).set(LOCALE_COOKIE, value, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
    httpOnly: true, // only the server reads it
    secure: process.env.NODE_ENV === "production",
  });

  const user = await getCurrentUser();
  if (user) await updateUserLocale(user.id, value);

  revalidatePath("/", "layout");
  return { ok: true };
}

/**
 * Remember the visitor's colour theme and re-render in it.
 * Not httpOnly, unlike the locale cookie: the switcher flips the attribute on
 * <html> straight away so the change is instant, then the server render
 * confirms it. The value is an allow-listed theme name, nothing sensitive.
 */
export async function setTheme(value: string): Promise<{ ok: boolean }> {
  if (!isTheme(value)) return { ok: false };

  (await cookies()).set(THEME_COOKIE, value, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  });

  revalidatePath("/", "layout");
  return { ok: true };
}
