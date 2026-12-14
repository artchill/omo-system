import "server-only";
import { wplusConfigured } from "./client";
import { runWplusSync, syncIsDue } from "./sync";

/**
 * Hourly W+ sync, started once per server process from instrumentation.ts.
 *
 * Each process checks every ten minutes whether the last run is an hour old.
 * The check reads the shared database, so the two web replicas take turns
 * rather than each running hourly; if both start at once, the database lock
 * in the sync lets one write and the other skip.
 */
const CHECK_EVERY_MS = 10 * 60_000;
const FIRST_CHECK_MS = 60_000;

const globals = globalThis as { __omoWplusTimer?: ReturnType<typeof setInterval> };

export function startWplusScheduler() {
  if (globals.__omoWplusTimer || !wplusConfigured()) return;
  const tick = async () => {
    try {
      if (await syncIsDue()) await runWplusSync("auto");
    } catch (error) {
      console.error("[wplus] scheduled check failed:", error instanceof Error ? error.message : error);
    }
  };
  // Jitter keeps two replicas that started together from checking in step.
  setTimeout(tick, FIRST_CHECK_MS + Math.random() * 30_000).unref?.();
  globals.__omoWplusTimer = setInterval(tick, CHECK_EVERY_MS + Math.random() * 60_000);
  globals.__omoWplusTimer.unref?.();
  console.log("[wplus] hourly sync scheduled");
}
