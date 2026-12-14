import "server-only";
import type { WplusApp, WplusInquiry } from "./map";

/**
 * Read-only calls to the W+ sales API. The token comes from the WINNING_PAT
 * environment variable on the server and is never sent to the browser or
 * written to logs or error messages.
 */

const DEFAULT_BASE = "https://plus-sales-api.winningenglishschool.com";
const PAGE_SIZE = 1000; // the API's maximum
const MAX_PAGES = 200; // 200 × 1000 leads: a guard against a runaway loop

export class WplusError extends Error {
  constructor(
    public code: "notConfigured" | "unauthorized" | "network" | "http",
    detail = "",
  ) {
    super(detail ? `${code}: ${detail}` : code);
  }
}

export function wplusConfigured(): boolean {
  return Boolean(process.env.WINNING_PAT?.trim());
}

type Page<T> = { data: T[]; meta?: { current_page?: number; last_page?: number } };

async function get<T>(app: WplusApp, path: string): Promise<T> {
  const token = process.env.WINNING_PAT?.trim();
  if (!token) throw new WplusError("notConfigured");
  const base = (process.env.WINNING_API_BASE?.trim() || DEFAULT_BASE).replace(/\/+$/, "");
  const url = `${base}/${app}${path}`;

  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, 1500 * attempt));
    let res: Response;
    try {
      res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
        signal: AbortSignal.timeout(60_000),
        cache: "no-store",
      });
    } catch (error) {
      // Includes the platform blocking outbound traffic, and DNS failures.
      lastError = new WplusError("network", (error as Error).cause ? String((error as Error).cause) : (error as Error).message);
      continue;
    }
    if (res.status === 401 || res.status === 403) throw new WplusError("unauthorized", String(res.status));
    if (res.status === 429 || res.status >= 500) {
      lastError = new WplusError("http", `${res.status} ${path.split("?")[0]}`);
      continue;
    }
    if (!res.ok) throw new WplusError("http", `${res.status} ${path.split("?")[0]}`);
    return (await res.json()) as T;
  }
  throw lastError;
}

async function getAll<T>(app: WplusApp, path: string): Promise<T[]> {
  const out: T[] = [];
  const sep = path.includes("?") ? "&" : "?";
  for (let page = 1; page <= MAX_PAGES; page++) {
    const body = await get<Page<T>>(app, `${path}${sep}per_page=${PAGE_SIZE}&page=${page}`);
    out.push(...(body.data ?? []));
    const last = body.meta?.last_page ?? page;
    if (page >= last || (body.data ?? []).length === 0) break;
  }
  return out;
}

export type WplusSource = { id: number; name: string };
export type WplusDetail = { id: number; name: string };
export type WplusUser = { id: number; name: string; email: string };

export const wplus = {
  inquiries: (app: WplusApp) => getAll<WplusInquiry>(app, "/inquiries"),
  sources: (app: WplusApp) => getAll<WplusSource>(app, "/inquiry_sources"),
  details: async (app: WplusApp, sourceId: string) =>
    (await get<{ data: WplusDetail[] }>(app, `/inquiry_sources/${encodeURIComponent(sourceId)}/details`)).data ?? [],
  users: (app: WplusApp) => getAll<WplusUser>(app, "/users"),
};
