import "server-only";
import { insertAuditLog } from "@/db/audit-log";
import { execute, inTransaction, queryAll, queryOne } from "@/db/index";
import { insertLead } from "@/db/leads";
import { getSetting, setSetting } from "@/db/settings";
import { insertSource, insertSubSource, listSourcesWithSubs } from "@/db/sources";
import { listUsers } from "@/db/users";
import { wplus, WplusError, wplusConfigured } from "./client";
import { mapInquiry, phoneKey, WPLUS_APPS, type MappedLead, type WplusApp } from "./map";

/**
 * Pulls leads from W+ (Plus and Kids) into OMO.
 *
 * Only adds: a W+ lead already in OMO is never changed, so the team's own
 * edits stand. A lead that came in earlier by spreadsheet is recognised by
 * phone or email and linked to its W+ number instead of being added twice.
 * Leads W+ has closed come in archived: kept for matching, out of the lists.
 *
 * Every run reads the full W+ list (a handful of requests) rather than only
 * recent changes, so a lead that becomes visible later — reassigned to this
 * team, say — is still picked up.
 */

const LAST_RUN_KEY = "wplus_last_run";
/** Shared by both web replicas: whoever holds it writes, the other skips. */
const LOCK_SQL = "SELECT pg_try_advisory_xact_lock(934, 2) AS ok";

export type AppCounts = { fetched: number; created: number; linked: number; archived: number; skipped: number };
export type SyncRun = {
  startedAt: string;
  finishedAt: string;
  trigger: "auto" | "manual";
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

/** Collects everything from W+ before the database is touched. */
async function fetchApp(app: WplusApp) {
  const [inquiries, sources, users] = await Promise.all([wplus.inquiries(app), wplus.sources(app), wplus.users(app)]);
  const sourceNames = new Map(sources.map((s) => [String(s.id), s.name.trim()]));
  const details = new Map<string, string>();
  const usedSources = new Set(inquiries.filter((q) => q.source_detail != null && q.source != null).map((q) => String(q.source)));
  for (const sourceId of usedSources) {
    for (const d of await wplus.details(app, sourceId)) details.set(String(d.id), d.name.trim());
  }
  const userEmails = new Map(users.map((u) => [u.id, u.email]));
  return inquiries.map((q) => mapInquiry(app, q, { sources: sourceNames, details, users: userEmails }));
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
  const run: SyncRun = { startedAt: new Date().toISOString(), finishedAt: "", trigger, ok: false, apps: {}, newSources: [] };
  try {
    if (!wplusConfigured()) throw new WplusError("notConfigured");
    const fetched = new Map<WplusApp, MappedLead[]>();
    for (const app of WPLUS_APPS) fetched.set(app, await fetchApp(app));

    const busy = await inTransaction(async () => {
      if (!((await queryOne(LOCK_SQL)) as { ok: boolean }).ok) return true;
      await write(fetched, run, userId);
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
  return run;
}

async function write(fetched: Map<WplusApp, MappedLead[]>, run: SyncRun, userId: number | null) {
  // Already linked, archived and deleted ones included: a lead someone
  // deleted in OMO must not come back on the next run.
  const linked = new Set(
    ((await queryAll("SELECT wplus_app, wplus_id FROM leads WHERE wplus_id IS NOT NULL")) as {
      wplus_app: string;
      wplus_id: number;
    }[]).map((r) => `${r.wplus_app}:${r.wplus_id}`),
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
    const counts: AppCounts = { fetched: leads.length, created: 0, linked: 0, archived: 0, skipped: 0 };
    run.apps[app] = counts;

    // Oldest first, so OMO's own ids follow W+'s order.
    for (const lead of [...leads].sort((a, b) => a.wplus_id - b.wplus_id)) {
      const key = `${app}:${lead.wplus_id}`;
      if (linked.has(key)) {
        counts.skipped += 1;
        continue;
      }
      linked.add(key);

      const match = byPhone.get(phoneKey(lead.phone)) ?? (lead.email ? byEmail.get(lead.email.toLowerCase()) : undefined);
      if (match) {
        await execute(
          "UPDATE leads SET wplus_app = ?, wplus_id = ?, wplus_ref = ?, updated_at = ? WHERE id = ?",
          app, lead.wplus_id, lead.wplus_ref, stamp, match,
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
      });
      if (lead.closed) {
        await execute("UPDATE leads SET archived_at = ? WHERE id = ?", stamp, id);
        counts.archived += 1;
      }
      await insertAuditLog({ user_id: userId, lead_id: id, entity: "lead", action: "import", changes: { name: lead.name, wplus_ref: lead.wplus_ref, via: "wplus" } });
      counts.created += 1;
    }
  }
}

/** For the hourly timer: true when the last attempt is an hour old or more. */
export async function syncIsDue(): Promise<boolean> {
  const last = await lastSyncRun();
  if (!last) return true;
  return Date.now() - new Date(last.startedAt).getTime() >= 55 * 60_000;
}
