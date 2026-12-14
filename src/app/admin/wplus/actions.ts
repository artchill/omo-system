"use server";

import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth";
import { runWplusSync } from "@/lib/wplus/sync";

export async function syncNowAction() {
  const user = await requirePermission("settings.manage");
  const run = await runWplusSync("manual", user.id);
  revalidatePath("/admin/wplus");
  revalidatePath("/leads");
  revalidatePath("/admin/sources");
  return { ok: run.ok, error: run.error };
}
