/**
 * 名單階段 — where a lead stands, the same six stages as W+ (Winning Plus /
 * Kids). For leads that come from W+ the sync keeps this in step with W+.
 * Labels live in messages/*.json under "LeadStage".
 */
export const LEAD_STAGES = ["lead", "active", "booked", "trial", "won", "closed"] as const;
export type LeadStage = (typeof LEAD_STAGES)[number];

export function isLeadStage(value: unknown): value is LeadStage {
  return typeof value === "string" && (LEAD_STAGES as readonly string[]).includes(value);
}
