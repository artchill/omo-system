"use server";

import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth";
import { insertAuditLog } from "@/db/audit-log";
import { inTransaction } from "@/db/index";
import {
  insertSource,
  updateSource,
  sourceNameExists,
  findSourceById,
  deleteSource,
  sourceUsageCounts,
  syncSubSources,
} from "@/db/sources";
import { SOURCE_GRADES } from "@/domain/enums";
import { cleanText } from "@/lib/validate";

/** A grade from the list, or "" for not set; anything else becomes "". */
function cleanGrade(raw: FormDataEntryValue | null): string {
  const g = cleanText(raw, 10);
  return (SOURCE_GRADES as readonly string[]).includes(g) ? g : "";
}

/**
 * The sub-source list as posted: a JSON array of { id?, name }. Names are
 * trimmed and capped, blanks dropped, and a repeat of an earlier name
 * (ignoring case) dropped too — the database would refuse it anyway.
 */
function readSubs(fd: FormData): { id?: number; name: string }[] {
  let raw: unknown;
  try {
    raw = JSON.parse(String(fd.get("subs") ?? "[]"));
  } catch {
    return [];
  }
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: { id?: number; name: string }[] = [];
  for (const item of raw.slice(0, 50)) {
    const name = String((item as { name?: unknown })?.name ?? "").trim().slice(0, 50);
    const id = Number((item as { id?: unknown })?.id) || undefined;
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    out.push({ id, name });
  }
  return out;
}

export async function createSourceAction(fd: FormData) {
  const user = await requirePermission("sources.manage");
  const name = cleanText(fd.get("name"), 50);
  const grade = cleanGrade(fd.get("grade"));
  const subs = readSubs(fd).map(({ name }) => ({ name }));

  if (!name) return { error: "name" as const };
  if (await sourceNameExists(name)) return { error: "sourceNameTaken" as const };

  await inTransaction(async () => {
    const id = await insertSource(name, grade);
    await syncSubSources(id, subs);
    await insertAuditLog({
      user_id: user.id,
      entity: "source",
      action: "create",
      changes: { id, name, grade, subs: subs.map((s) => s.name) },
    });
  });
  revalidatePath("/admin/sources");
  revalidatePath("/leads");
  return {};
}

export async function updateSourceAction(fd: FormData) {
  const user = await requirePermission("sources.manage");
  const id = parseInt(String(fd.get("id") ?? "0"), 10);
  const name = cleanText(fd.get("name"), 50);
  const grade = cleanGrade(fd.get("grade"));
  const active = fd.get("active") === "on" || fd.get("active") === "true";
  const subs = readSubs(fd);

  if (!name) return { error: "name" as const };
  const existing = await findSourceById(id);
  if (!existing) return { error: "notFound" as const };
  if (await sourceNameExists(name, id)) return { error: "sourceNameTaken" as const };

  await inTransaction(async () => {
    await updateSource(id, name, grade, active);
    const subChanges = await syncSubSources(id, subs);
    await insertAuditLog({
      user_id: user.id,
      entity: "source",
      action: "update",
      changes: {
        id,
        old: { name: existing.name, grade: existing.grade, active: existing.active },
        new: { name, grade, active },
        subs: subChanges,
      },
    });
  });
  revalidatePath("/admin/sources");
  revalidatePath("/leads");
  return {};
}

/**
 * Deletes a source nothing uses. One that leads still point at is refused
 * with the count, not deleted: removing it would either fail at the database
 * or, if forced, leave those leads with no source and lose where they came
 * from. Deactivating keeps the history and hides it from new leads.
 */
export async function deleteSourceAction(
  id: number,
): Promise<{ error?: "notFound" | "inUse"; count?: number }> {
  const user = await requirePermission("sources.manage");
  const existing = await findSourceById(id);
  if (!existing) return { error: "notFound" };

  const count = (await sourceUsageCounts()).get(id) ?? 0;
  if (count > 0) return { error: "inUse", count };

  await deleteSource(id);
  await insertAuditLog({
    user_id: user.id,
    entity: "source",
    action: "delete",
    changes: { id, name: existing.name, grade: existing.grade },
  });
  revalidatePath("/admin/sources");
  return {};
}
