import "server-only";
import { insertAuditLog } from "@/db/audit-log";
import { execute, inTransaction, queryAll, queryOne } from "@/db/index";
import { insertLead } from "@/db/leads";
import { getSetting, setSetting } from "@/db/settings";
import { insertSource, insertSubSource, listSourcesWithSubs } from "@/db/sources";
import { listUsers } from "@/db/users";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { wplus, WplusError, wplusConfigured, type WplusDetail, type WplusSource, type WplusUser } from "./client";
import { mapInquiry, phoneKey, WPLUS_APPS, type MappedLead, type WplusApp, type WplusInquiry } from "./map";

/**
 * Pulls leads from W+ (Plus and Kids) into OMO.
 *
 * Adds new W+ leads. A W+ lead already in OMO keeps the team's own edits;
 * only its 名單階段 (stage) is updated, so stages follow W+. A lead that came
 * in earlier by spreadsheet is recognised by phone or email and linked to
 * its W+ number instead of being added twice.
 *
 * Every run reads the full W+ list (a handful of requests) rather than only
 * recent changes, so a lead that becomes visible later — reassigned to this
 * team, say — is still picked up.
 */

const LAST_RUN_KEY = "wplus_last_run";
/** Shared by both web replicas: whoever holds it writes, the other skips. */
const LOCK_SQL = "SELECT pg_try_advisory_xact_lock(934, 3) AS ok";

export type AppCounts = {
  fetched: number;
  created: number;
  linked: number;
  /** Already in OMO; their 名單階段 moved to match W+. */
  stageUpdated: number;
  skipped: number;
  /** Older runs only, from before stages: closed leads came in archived. */
  archived?: number;
};
export type SyncRun = {
  startedAt: string;
  finishedAt: string;
  /** auto: hourly on this server. manual: Sync now. gitlab: pushed by the GitLab schedule. */
  trigger: "auto" | "manual" | "gitlab";
  ok: boolean;
  error?: string;
  apps: Partial<Record<WplusApp, AppCounts>>;
  newSources: string[];
};

export async function lastSyncRun(): Promise<SyncRun | null> {
  const raw = await getSetting(LAST_RUN_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as SyncRun;
  } catch {
    return null;
  }
}

/** Everything the sync reads from W+ for one system, as W+ sends it. */
export type RawApp = {
  inquiries: WplusInquiry[];
  sources: WplusSource[];
  /** Sub-sources of the sources the inquiries use. */
  details: WplusDetail[];
  users: WplusUser[];
};

/** Collects everything from W+ before the database is touched. */
async function fetchApp(app: WplusApp): Promise<RawApp> {
  const [inquiries, sources, users] = await Promise.all([wplus.inquiries(app), wplus.sources(app), wplus.users(app)]);
  const details: WplusDetail[] = [];
  const usedSources = new Set(inquiries.filter((q) => q.source_detail != null && q.source != null).map((q) => String(q.source)));
  for (const sourceId of usedSources) details.push(...(await wplus.details(app, sourceId)));
  return { inquiries, sources, details, users };
}

function mapApp(app: WplusApp, raw: RawApp): MappedLead[] {
  const lookups = {
    sources: new Map(raw.sources.map((s) => [String(s.id), String(s.name ?? "").trim()])),
    details: new Map(raw.details.map((d) => [String(d.id), String(d.name ?? "").trim()])),
    users: new Map(raw.users.map((u) => [u.id, String(u.email ?? "")])),
  };
  return raw.inquiries.map((q) => mapInquiry(app, q, lookups));
}

let running: Promise<SyncRun> | null = null;

/** Runs a sync unless one is already going in this process. */
export function runWplusSync(trigger: SyncRun["trigger"], userId: number | null = null): Promise<SyncRun> {
  running ??= doSync(trigger, userId).finally(() => {
    running = null;
  });
  return running;
}

async function doSync(trigger: SyncRun["trigger"], userId: number | null): Promise<SyncRun> {
  return record(trigger, userId, async () => {
    if (!wplusConfigured()) throw new WplusError("notConfigured");
    const raw: Partial<Record<WplusApp, RawApp>> = {};
    for (const app of WPLUS_APPS) raw[app] = await fetchApp(app);
    return raw;
  });
}

/** The GitLab schedule fetched W+ itself and sends the data here. */
export function ingestWplus(raw: Partial<Record<WplusApp, RawApp>>): Promise<SyncRun> {
  return record("gitlab", null, async () => raw);
}

async function record(
  trigger: SyncRun["trigger"],
  userId: number | null,
  load: () => Promise<Partial<Record<WplusApp, RawApp>>>,
): Promise<SyncRun> {
  const run: SyncRun = { startedAt: new Date().toISOString(), finishedAt: "", trigger, ok: false, apps: {}, newSources: [] };
  try {
    const raw = await load();
    const mapped = new Map<WplusApp, MappedLead[]>();
    for (const app of WPLUS_APPS) if (raw[app]) mapped.set(app, mapApp(app, raw[app]!));

    const busy = await inTransaction(async () => {
      if (!((await queryOne(LOCK_SQL)) as { ok: boolean }).ok) return true;
      await write(mapped, run, userId);
      return false;
    });
    if (busy) throw new Error("busy");
    run.ok = true;
  } catch (error) {
    run.error = error instanceof WplusError ? error.code : error instanceof Error && error.message === "busy" ? "busy" : "failed";
    // The detail goes to the server log only; it never holds the token.
    console.error("[wplus] sync failed:", error instanceof Error ? error.message : error);
  }
  run.finishedAt = new Date().toISOString();
  // A run that found another one writing leaves that run's record alone.
  if (run.error !== "busy") await setSetting(LAST_RUN_KEY, JSON.stringify(run));
  // A request made before this run started is now answered.
  if (run.ok) {
    const requested = await syncRequest();
    if (requested && requested.at <= run.startedAt) await execute("DELETE FROM settings WHERE key = ?", REQUEST_KEY);
  }
  return run;
}

async function write(fetched: Map<WplusApp, MappedLead[]>, run: SyncRun, userId: number | null) {
  // Already linked, archived and deleted ones included: a lead someone
  // deleted in OMO must not come back on the next run.
  const linked = new Map(
    ((await queryAll("SELECT id, wplus_app, wplus_id, stage FROM leads WHERE wplus_id IS NOT NULL")) as {
      id: number;
      wplus_app: string;
      wplus_id: number;
      stage: string;
    }[]).map((r) => [`${r.wplus_app}:${r.wplus_id}`, { id: r.id, stage: r.stage }]),
  );

  // Spreadsheet-era leads that may be the same person, by phone and email.
  const byPhone = new Map<string, number>();
  const byEmail = new Map<string, number>();
  for (const r of (await queryAll(
    "SELECT id, phone, email FROM leads WHERE wplus_id IS NULL AND deleted_at IS NULL ORDER BY id",
  )) as { id: number; phone: string; email: string }[]) {
    const p = phoneKey(r.phone);
    if (p && !byPhone.has(p)) byPhone.set(p, r.id);
    const e = r.email.trim().toLowerCase();
    if (e && !byEmail.has(e)) byEmail.set(e, r.id);
  }
  const forget = (id: number) => {
    for (const map of [byPhone, byEmail]) for (const [k, v] of map) if (v === id) map.delete(k);
  };

  const members = new Map(
    (await listUsers()).filter((u) => u.active === 1).map((u) => [u.email.toLowerCase(), u]),
  );

  // Sources and sub-sources by name, switched-off ones included so a name is
  // reused rather than created twice. Missing ones are added with no grade,
  // the same as a spreadsheet import, for the admin to grade later.
  const sources = new Map<string, number>();
  const subs = new Map<number, Map<string, number>>();
  for (const s of await listSourcesWithSubs(true)) {
    sources.set(s.name.toLowerCase(), s.id);
    subs.set(s.id, new Map(s.subs.map((x) => [x.name.toLowerCase(), x.id])));
  }
  const sourceId = async (name?: string) => {
    if (!name) return undefined;
    const found = sources.get(name.toLowerCase());
    if (found) return found;
    const id = await insertSource(name, "");
    sources.set(name.toLowerCase(), id);
    subs.set(id, new Map());
    run.newSources.push(name);
    await insertAuditLog({ user_id: userId, entity: "source", action: "create", changes: { id, name, grade: "", via: "wplus" } });
    return id;
  };
  const subSourceId = async (srcId: number | undefined, name?: string) => {
    if (!srcId || !name) return undefined;
    const bySource = subs.get(srcId)!;
    const found = bySource.get(name.toLowerCase());
    if (found) return found;
    const id = await insertSubSource(srcId, name);
    bySource.set(name.toLowerCase(), id);
    await insertAuditLog({ user_id: userId, entity: "source", action: "update", changes: { id: srcId, subs: { added: [name] }, via: "wplus" } });
    return id;
  };

  const stamp = new Date().toISOString();
  for (const [app, leads] of fetched) {
    const counts: AppCounts = { fetched: leads.length, created: 0, linked: 0, stageUpdated: 0, skipped: 0 };
    run.apps[app] = counts;

    // Oldest first, so OMO's own ids follow W+'s order.
    for (const lead of [...leads].sort((a, b) => a.wplus_id - b.wplus_id)) {
      const key = `${app}:${lead.wplus_id}`;
      const existing = linked.get(key);
      if (existing) {
        // Everything else the team owns; the stage follows W+.
        if (existing.stage !== lead.stage) {
          await execute("UPDATE leads SET stage = ?, updated_at = ? WHERE id = ?", lead.stage, stamp, existing.id);
          await insertAuditLog({ user_id: userId, lead_id: existing.id, entity: "lead", action: "update", changes: { stage: [existing.stage, lead.stage], via: "wplus" } });
          existing.stage = lead.stage;
          counts.stageUpdated += 1;
        } else {
          counts.skipped += 1;
        }
        continue;
      }
      linked.set(key, { id: 0, stage: lead.stage });

      const match = byPhone.get(phoneKey(lead.phone)) ?? (lead.email ? byEmail.get(lead.email.toLowerCase()) : undefined);
      if (match) {
        await execute(
          "UPDATE leads SET wplus_app = ?, wplus_id = ?, wplus_ref = ?, stage = ?, updated_at = ? WHERE id = ?",
          app, lead.wplus_id, lead.wplus_ref, lead.stage, stamp, match,
        );
        forget(match);
        await insertAuditLog({ user_id: userId, lead_id: match, entity: "lead", action: "update", changes: { wplus_ref: [null, lead.wplus_ref], via: "wplus" } });
        counts.linked += 1;
        continue;
      }

      const owner = lead.owner_email ? members.get(lead.owner_email) : undefined;
      const srcId = await sourceId(lead.source_name);
      const id = await insertLead({
        name: lead.name,
        phone: lead.phone,
        email: lead.email,
        line_id: lead.line_id,
        source_id: srcId,
        sub_source_id: await subSourceId(srcId, lead.sub_source_name),
        // The W+ owner is the lead's sales person, as in a W+ export — unless
        // that person is an assistant in OMO.
        assistant_id: owner?.role === "assistant" ? owner.id : undefined,
        sales_id: owner && owner.role !== "assistant" ? owner.id : undefined,
        entry_date: lead.entry_date || stamp.slice(0, 10),
        entry_time: lead.entry_time,
        note: lead.note,
        lead_note: lead.lead_note,
        wplus_app: app,
        wplus_id: lead.wplus_id,
        wplus_ref: lead.wplus_ref,
        stage: lead.stage,
      });
      await insertAuditLog({ user_id: userId, lead_id: id, entity: "lead", action: "import", changes: { name: lead.name, wplus_ref: lead.wplus_ref, via: "wplus" } });
      counts.created += 1;
    }
  }
}

/**
 * True when the last attempt is old enough for the next hourly run. The
 * margin is wide because GitLab starts scheduled runs up to ~10 minutes
 * late, so an hourly schedule must not be skipped for being a bit early.
 */
export async function syncIsDue(): Promise<boolean> {
  const last = await lastSyncRun();
  if (!last) return true;
  return Date.now() - new Date(last.startedAt).getTime() >= 45 * 60_000;
}

// ── Key for the GitLab schedule ───────────────────────────────────
// Only a SHA-256 of the key is stored; the key itself is shown once, when an
// admin creates it, to be pasted into GitLab. Replacing it stops the old one.

const INGEST_KEY = "wplus_ingest_key";

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

export async function hasIngestKey(): Promise<{ set: boolean; createdAt?: string }> {
  const raw = await getSetting(INGEST_KEY);
  if (!raw) return { set: false };
  try {
    return { set: true, createdAt: (JSON.parse(raw) as { createdAt: string }).createdAt };
  } catch {
    return { set: false };
  }
}

/** Hex only, so GitLab can mask it as a CI/CD variable. */
export async function createIngestKey(): Promise<string> {
  const key = randomBytes(32).toString("hex");
  await setSetting(INGEST_KEY, JSON.stringify({ sha256: sha256(key), createdAt: new Date().toISOString() }));
  return key;
}

export async function verifyIngestKey(key: string): Promise<boolean> {
  const raw = await getSetting(INGEST_KEY);
  if (!raw || !key) return false;
  let stored: string;
  try {
    stored = (JSON.parse(raw) as { sha256: string }).sha256;
  } catch {
    return false;
  }
  const a = Buffer.from(sha256(key), "hex");
  const b = Buffer.from(stored, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

// ── Sync now, when the GitLab schedule does the syncing ───────────
// The server cannot start a GitLab job, so the button leaves a request and
// the schedule, which checks every few minutes, picks it up.

const REQUEST_KEY = "wplus_sync_requested";

export async function syncRequest(): Promise<{ at: string; by: number | null } | null> {
  const raw = await getSetting(REQUEST_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as { at: string; by: number | null };
  } catch {
    return null;
  }
}

export async function requestSync(userId: number) {
  await setSetting(REQUEST_KEY, JSON.stringify({ at: new Date().toISOString(), by: userId }));
}

/** Asked by the GitLab schedule before it reads W+: is there anything to do? */
export async function gitlabSyncDue(): Promise<{ due: boolean; reason: "requested" | "hourly" | "none" }> {
  if (await syncRequest()) return { due: true, reason: "requested" };
  if (await syncIsDue()) return { due: true, reason: "hourly" };
  return { due: false, reason: "none" };
}
