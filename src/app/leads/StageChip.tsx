import { STAGE_TYPES } from "@/domain/enums";

/**
 * 階段 shown as a colour chip, the same colours on the list and on the lead
 * page so a stage is recognisable at a glance in either place.
 *
 * The four stages are a progression, so the colours run cool to warm rather
 * than being arbitrary.
 */
const TONE: Record<string, string> = {
  valid: "tone-sky",
  consult: "tone-blue",
  invite_trial: "tone-violet",
  trial: "tone-emerald",
};

export function StageChip({
  stage,
  label,
  className = "",
}: {
  stage: string;
  label: string;
  className?: string;
}) {
  const tone = TONE[stage] ?? "tone-neutral";
  return (
    <span
      className={`tone ${tone} ${className}`}
    >
      {label}
    </span>
  );
}

/** Narrows a stored value to a known stage, for translation. */
export function isStage(v: string | null): v is (typeof STAGE_TYPES)[number] {
  return !!v && (STAGE_TYPES as readonly string[]).includes(v);
}
