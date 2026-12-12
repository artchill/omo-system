import "server-only";
import { isRole, type Role } from "@/domain/roles";
import { execute, queryAll, queryOne } from "./index";

export async function getSetting(key: string): Promise<string | undefined> {
  const row = (await queryOne("SELECT value FROM settings WHERE key = ?", key)) as
    | { value: string }
    | undefined;
  return row?.value;
}

export async function setSetting(key: string, value: string) {
  await execute(
    "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    key,
    value,
  );
}

export async function getAllSettings(): Promise<Record<string, string>> {
  const rows = (await queryAll("SELECT key, value FROM settings")) as {
    key: string;
    value: string;
  }[];
  const result: Record<string, string> = {};
  for (const row of rows) result[row.key] = row.value;
  return result;
}

/** Peak months as an array of month numbers (1-12). */
export async function getPeakMonths(): Promise<number[]> {
  const val = (await getSetting("peak_months")) ?? "1,2,7,8";
  return val
    .split(",")
    .map((s) => parseInt(s.trim(), 10))
    .filter((n) => !isNaN(n));
}

/** Check if a date falls in peak season. */
export async function isPeakSeason(dateStr: string): Promise<boolean> {
  const month = new Date(dateStr).getMonth() + 1;
  return (await getPeakMonths()).includes(month);
}

export async function getCountdownDays(): Promise<{
  newLead: number;
  grace: number;
  active: number;
  consult: number;
}> {
  return {
    newLead: parseInt((await getSetting("countdown_new")) ?? "3", 10),
    grace: parseInt((await getSetting("countdown_grace")) ?? "1", 10),
    active: parseInt((await getSetting("countdown_active")) ?? "10", 10),
    consult: parseInt((await getSetting("countdown_consult")) ?? "30", 10),
  };
}

export async function getCommissionDefaults(): Promise<{
  regFee: number;
  rateNormal: number;
  rateCamp: number;
  rateDay: number;
}> {
  return {
    regFee: parseFloat((await getSetting("default_reg_fee")) ?? "100"),
    rateNormal: parseFloat((await getSetting("default_rate_normal")) ?? "0.35"),
    rateCamp: parseFloat((await getSetting("default_rate_camp")) ?? "0.25"),
    rateDay: parseFloat((await getSetting("default_rate_day")) ?? "0.20"),
  };
}

/**
 * Roles that see the home dashboard — cards and the assistant comparisons
 * alike — from the dashboard_visibility setting. Unknown words are dropped,
 * and admin is always included so nobody can lock the admins out.
 */
export async function dashboardRoles(): Promise<Role[]> {
  const raw = (await getSetting("dashboard_visibility")) ?? "admin,sales";
  const listed = raw
    .split(",")
    .map((r) => r.trim())
    .filter(isRole);
  return [...new Set<Role>(["admin", ...listed])];
}
