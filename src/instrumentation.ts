/**
 * Runs once when the server starts. Only the Node.js server starts the
 * hourly W+ sync; it does nothing unless WINNING_PAT is set.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { startWplusScheduler } = await import("./lib/wplus/scheduler");
    startWplusScheduler();
  }
}
