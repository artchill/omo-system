"use server";

import { revalidatePath } from "next/cache";
import { insertAuditLog } from "@/db/audit-log";
import { findUserById, updateUserContact, updateUserPassword } from "@/db/users";
import { SELF_EDITABLE_FIELDS } from "@/domain/roles";
import { requireUser } from "@/lib/auth";
import type { FormState } from "@/lib/errors";
import { hashPassword, verifyPassword } from "@/lib/password";
import { createSession, destroyAllSessionsFor } from "@/lib/session";
import { clearFailures, recordFailure, tooManyFailures } from "@/lib/throttle";
import { cleanText, MIN_PASSWORD_LENGTH } from "@/lib/validate";

/** My profile: the contact fields this person's role may change. */
export async function updateMyContactAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireUser();
  const current = await findUserById(me.id);
  if (!current) return { error: "notFound" };

  // Anything not on the role's list keeps its stored value, whatever was posted.
  const allowed: readonly string[] = SELF_EDITABLE_FIELDS[me.role];
  const phone = allowed.includes("phone") ? cleanText(formData.get("phone"), 30) : current.phone;
  const lineId = allowed.includes("line_id") ? cleanText(formData.get("line_id"), 60) : current.line_id;

  const changes: Record<string, [string, string]> = {};
  if (phone !== current.phone) changes.phone = [current.phone, phone];
  if (lineId !== current.line_id) changes.line_id = [current.line_id, lineId];
  if (Object.keys(changes).length === 0) return { saved: true };

  await updateUserContact(me.id, phone, lineId);
  await insertAuditLog({ user_id: me.id, entity: "user", action: "update", changes: { id: me.id, ...changes, via: "profile" } });
  revalidatePath("/account");
  revalidatePath("/admin/users");
  return { saved: true };
}

/**
 * Changing one's own password needs the current one. A wrong guess counts
 * toward the same lock-out as a failed sign-in, so this form cannot be used
 * to try passwords on an unattended screen. Afterwards every other session
 * of this person is signed out; this browser stays signed in.
 */
export async function changeMyPasswordAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireUser();
  const currentPassword = String(formData.get("currentPassword") ?? "");
  const next = String(formData.get("newPassword") ?? "");
  const confirm = String(formData.get("confirmPassword") ?? "");

  if (await tooManyFailures(me.email)) return { error: "locked" };
  const user = await findUserById(me.id);
  if (!user) return { error: "notFound" };
  if (!(await verifyPassword(currentPassword, user.password_hash))) {
    await recordFailure(me.email);
    return { error: "passwordWrong" };
  }
  if (next.length < MIN_PASSWORD_LENGTH || next.length > 200) return { error: "passwordShort" };
  if (next !== confirm) return { error: "passwordMismatch" };
  if (next === currentPassword) return { error: "passwordSame" };

  await updateUserPassword(me.id, await hashPassword(next));
  await clearFailures(me.email);
  await destroyAllSessionsFor(me.id);
  await createSession(me.id);
  await insertAuditLog({ user_id: me.id, entity: "user", action: "update", changes: { id: me.id, password: "changed", via: "profile" } });
  return { saved: true };
}
