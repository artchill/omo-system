"use server";

import { revalidatePath } from "next/cache";
import {
  deleteAnnouncement,
  findAnnouncement,
  insertAnnouncement,
  markAllAnnouncementsRead,
  updateAnnouncement,
} from "@/db/announcements";
import { insertAuditLog } from "@/db/audit-log";
import { requirePermission, requireUser } from "@/lib/auth";
import type { FormState } from "@/lib/errors";

function read(formData: FormData) {
  return {
    title: String(formData.get("title") ?? "").trim().slice(0, 120),
    // Keep the author's line breaks; only trim the ends.
    body: String(formData.get("body") ?? "").replace(/\r\n/g, "\n").trim().slice(0, 5000),
    pinned: formData.get("pinned") === "on",
  };
}

export async function postAnnouncementAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requirePermission("announcements.manage");
  const a = read(formData);
  if (!a.title) return { error: "titleRequired" };
  const id = await insertAnnouncement({ ...a, created_by: user.id });
  await insertAuditLog({ user_id: user.id, entity: "announcement", action: "create", changes: { id, title: a.title } });
  revalidatePath("/", "layout");
  return { saved: true };
}

export async function editAnnouncementAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requirePermission("announcements.manage");
  const id = Number(formData.get("id"));
  const current = Number.isInteger(id) ? await findAnnouncement(id) : undefined;
  if (!current) return { error: "notFound" };
  const a = read(formData);
  if (!a.title) return { error: "titleRequired" };
  await updateAnnouncement(id, a);
  await insertAuditLog({ user_id: user.id, entity: "announcement", action: "update", changes: { id, title: [current.title, a.title] } });
  revalidatePath("/announcements");
  return { saved: true };
}

export async function deleteAnnouncementAction(id: number) {
  const user = await requirePermission("announcements.manage");
  const current = Number.isInteger(id) ? await findAnnouncement(id) : undefined;
  if (!current) return { error: "notFound" as const };
  await deleteAnnouncement(id);
  await insertAuditLog({ user_id: user.id, entity: "announcement", action: "delete", changes: { id, title: current.title } });
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Called once the page is on screen, so prefetching never marks anything read. */
export async function markAnnouncementsReadAction() {
  const user = await requireUser();
  await markAllAnnouncementsRead(user.id);
  revalidatePath("/", "layout");
}
