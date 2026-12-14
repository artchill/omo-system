import { WPLUS_APPS, type WplusApp } from "@/lib/wplus/map";
import { gitlabSyncDue, ingestWplus, verifyIngestKey, type RawApp } from "@/lib/wplus/sync";

/**
 * Receives W+ leads from the GitLab schedule (scripts/wplus-push.mjs).
 *
 * The live server cannot call W+ itself, so a GitLab job fetches the data and
 * posts it here. The request must carry the sync key an admin created on the
 * W+ sync page; nothing else on this route is reachable without it.
 */

const MAX_BYTES = 60 * 1024 * 1024;
const MAX_ROWS = 200_000;

const isList = (value: unknown, max = MAX_ROWS): value is unknown[] => Array.isArray(value) && value.length <= max;
const hasId = (row: unknown) => typeof row === "object" && row !== null && Number.isInteger((row as { id: unknown }).id);

function readApp(value: unknown): RawApp | null {
  if (typeof value !== "object" || value === null) return null;
  const { inquiries, sources, details, users } = value as Record<string, unknown>;
  if (!isList(inquiries) || !isList(sources, 10_000) || !isList(details, 100_000) || !isList(users, 10_000)) return null;
  if (![inquiries, sources, details, users].every((list) => list.every(hasId))) return null;
  return { inquiries, sources, details, users } as RawApp;
}

async function authorised(request: Request) {
  const key = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim() ?? "";
  return verifyIngestKey(key);
}

const refuse = () => Response.json({ ok: false, error: "unauthorized" }, { status: 401 });

/** The schedule checks this first: a Sync now request, or an hour gone by. */
export async function GET(request: Request) {
  if (!(await authorised(request))) return refuse();
  return Response.json(await gitlabSyncDue(), { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  if (!(await authorised(request))) return refuse();
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BYTES) {
    return Response.json({ ok: false, error: "tooLarge" }, { status: 413 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false, error: "badJson" }, { status: 400 });
  }

  const raw: Partial<Record<WplusApp, RawApp>> = {};
  for (const app of WPLUS_APPS) {
    const value = (body as Record<string, unknown> | null)?.[app];
    if (value === undefined) continue;
    const parsed = readApp(value);
    if (!parsed) return Response.json({ ok: false, error: "badShape", app }, { status: 400 });
    raw[app] = parsed;
  }
  if (Object.keys(raw).length === 0) return Response.json({ ok: false, error: "empty" }, { status: 400 });

  const run = await ingestWplus(raw);
  return Response.json(run, { status: run.ok ? 200 : run.error === "busy" ? 409 : 500 });
}
