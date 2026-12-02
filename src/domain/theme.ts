/**
 * Colour themes. Dark is the original design and stays the default.
 *
 * The choice lives in a cookie rather than localStorage so the server can
 * render the right theme on the first response. Reading it on the client
 * instead would paint a dark page and then flip it, which is the flash every
 * theme switcher is judged by.
 */
export const THEMES = ["dark", "light"] as const;
export type Theme = (typeof THEMES)[number];

export const THEME_COOKIE = "omo_theme";
export const DEFAULT_THEME: Theme = "dark";

export function isTheme(value: unknown): value is Theme {
  return typeof value === "string" && (THEMES as readonly string[]).includes(value);
}
