import assert from "node:assert/strict";
import { test } from "node:test";
import { presetRange } from "../src/lib/dashboard-range.ts";

test("week starts on Monday", () => {
  assert.deepEqual(presetRange("week", "2026-12-11"), { from: "2026-12-07", to: "2026-12-11" }); // Friday
  assert.deepEqual(presetRange("week", "2026-12-07"), { from: "2026-12-07", to: "2026-12-07" }); // Monday
  assert.deepEqual(presetRange("week", "2026-12-13"), { from: "2026-12-07", to: "2026-12-13" }); // Sunday
});

test("last month, across a year and a short February", () => {
  assert.deepEqual(presetRange("lastMonth", "2027-01-15"), { from: "2026-12-01", to: "2026-12-31" });
  assert.deepEqual(presetRange("lastMonth", "2028-03-01"), { from: "2028-02-01", to: "2028-02-29" });
});

test("this month and today", () => {
  assert.deepEqual(presetRange("month", "2026-12-11"), { from: "2026-12-01", to: "2026-12-11" });
  assert.deepEqual(presetRange("today", "2026-12-11"), { from: "2026-12-11", to: "2026-12-11" });
});

test("address parsing falls back safely", async () => {
  const { resolveDashboardRange } = await import("../src/lib/dashboard-range.ts");
  const today = "2026-12-11";
  assert.deepEqual(resolveDashboardRange({}, today), { preset: "month", from: "2026-12-01", to: "2026-12-11" });
  assert.deepEqual(resolveDashboardRange({ range: "custom", from: "2026-12-09", to: "2026-11-02" }, today), {
    preset: "custom", from: "2026-11-02", to: "2026-12-09",
  });
  // An impossible day or a missing end is not a custom range.
  assert.equal(resolveDashboardRange({ range: "custom", from: "2026-02-30", to: "2026-03-01" }, today).preset, "month");
  assert.equal(resolveDashboardRange({ range: "nonsense" }, today).preset, "month");
});
