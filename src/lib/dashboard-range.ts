/**
 * The dashboard's period, from its address. Days are Taipei calendar days,
 * both ends included. A week starts on Monday.
 */
// Dependency-free on purpose: `today` is passed in (todayISO() on the page),
// which keeps this pure and testable with Node's own runner.

export const DASHBOARD_PRESETS = ["today", "week", "month", "lastMonth", "custom"] as const;
export type DashboardPreset = (typeof DASHBOARD_PRESETS)[number];
export const DEFAULT_DASHBOARD_PRESET = "month" satisfies DashboardPreset;

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** Date arithmetic on a YYYY-MM-DD string, in UTC so no timezone shifts it. */
function shift(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function isRealDay(s: string): boolean {
  return ISO.test(s) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
}

export function presetRange(preset: Exclude<DashboardPreset, "custom">, today: string) {
  switch (preset) {
    case "today":
      return { from: today, to: today };
    case "week": {
      const weekday = new Date(`${today}T00:00:00Z`).getUTCDay(); // 0 = Sunday
      return { from: shift(today, -((weekday + 6) % 7)), to: today };
    }
    case "month":
      return { from: `${today.slice(0, 7)}-01`, to: today };
    case "lastMonth": {
      const lastDay = shift(`${today.slice(0, 7)}-01`, -1);
      return { from: `${lastDay.slice(0, 7)}-01`, to: lastDay };
    }
  }
}

type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

/**
 * Reads ?range=…&from=…&to=…. A custom range needs two real days; reversed
 * ends are put in order rather than refused. Anything unusable falls back to
 * this month.
 */
export function resolveDashboardRange(sp: Params, today: string): {
  preset: DashboardPreset;
  from: string;
  to: string;
} {
  const preset = one(sp.range) as DashboardPreset;
  if (preset === "custom") {
    const a = one(sp.from);
    const b = one(sp.to);
    if (isRealDay(a) && isRealDay(b)) {
      return a <= b ? { preset, from: a, to: b } : { preset, from: b, to: a };
    }
  } else if ((DASHBOARD_PRESETS as readonly string[]).includes(preset)) {
    return { preset, ...presetRange(preset as Exclude<DashboardPreset, "custom">, today) };
  }
  return { preset: DEFAULT_DASHBOARD_PRESET, ...presetRange("month", today) };
}
