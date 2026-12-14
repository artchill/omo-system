"use server";

import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth";
import { insertAuditLog } from "@/db/audit-log";
import { createIngestKey, requestSync, runWplusSync } from "@/lib/wplus/sync";

export async function syncNowAction() {
  const user = await requirePermission("settings.manage");
  const run = await runWplusSync("manual", user.id);
  revalidatePath("/admin/wplus");
  revalidatePath("/leads");
  revalidatePath("/admin/sources");
  return { ok: run.ok, error: run.error };
}

export async function createIngestKeyAction() {
  const user = await requirePermission("settings.manage");
  const key = await createIngestKey();
  await insertAuditLog({ user_id: user.id, entity: "setting", action: "update", changes: { wplus_ingest_key: "replaced" } });
  revalidatePath("/admin/wplus");
  return { key };
}

/** GitLab mode: leave a request for the schedule to pick up. */
export async function requestSyncAction() {
  const user = await requirePermission("settings.manage");
  await requestSync(user.id);
  revalidatePath("/admin/wplus");
  return { ok: true };
}
