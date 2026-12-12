"use server";

import { revalidatePath } from "next/cache";
import { isRole } from "@/domain/roles";
import { requirePermission } from "@/lib/auth";
import { setSetting } from "@/db/settings";
import { insertAuditLog } from "@/db/audit-log";

const ALLOWED_KEYS = [
  "peak_months",
  "countdown_new",
  "countdown_grace",
  "countdown_active",
  "countdown_consult",
  "default_reg_fee",
  "default_rate_normal",
  "default_rate_camp",
  "default_rate_day",
  "dashboard_visibility",
];

export async function saveSettingsAction(fd: FormData) {
  const user = await requirePermission("settings.manage");

  const changes: Record<string, [string, string]> = {};

  for (const key of ALLOWED_KEYS) {
    if (key === "dashboard_visibility") {
      // One checkbox per role. Only real roles are kept, and admin always,
      // so a save can never lock the admins out of their own dashboard.
      if (!fd.has("dashboard_visibility_sent")) continue;
      const roles = fd.getAll("dashboard_visibility").map(String).filter(isRole);
      const value = [...new Set(["admin", ...roles])].join(",");
      await setSetting(key, value);
      changes[key] = ["", value];
      continue;
    }
    const val = fd.get(key);
    if (val !== null) {
      const value = String(val).trim();
      await setSetting(key, value);
      changes[key] = ["", value]; // We don't track old values here for simplicity
    }
  }

  await insertAuditLog({
    user_id: user.id,
    entity: "settings",
    action: "update",
    changes,
  });

  revalidatePath("/admin/settings");
  return { ok: true };
}
