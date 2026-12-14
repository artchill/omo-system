import type { LeadStage } from "@/domain/lead-stage";

/**
 * 名單階段 as a colour chip, on the list and the lead page. The open stages
 * run cool to warm as a lead moves along; won is green and closed is grey.
 */
const TONE: Record<LeadStage, string> = {
  lead: "tone-neutral",
  active: "tone-sky",
  booked: "tone-blue",
  trial: "tone-violet",
  won: "tone-emerald",
  closed: "tone-neutral",
};

export function LeadStageChip({ stage, label }: { stage: LeadStage; label: string }) {
  return <span className={`tone ${TONE[stage]} ${stage === "closed" ? "opacity-70" : ""}`}>{label}</span>;
}
