"use client";

import { statusGroup, type LeadStatus } from "@/domain/lead-status";

/** Tones carry the colour, so both themes stay legible. */
const BG: Record<string, string> = {
  open: "tone-blue",
  paused: "tone-amber",
  closed: "tone-neutral",
  won: "tone-emerald",
};

export function StatusBadge({
  status,
  label,
}: {
  status: LeadStatus;
  label: string;
}) {
  const group = statusGroup(status);
  return (
    <span
      className={`tone rounded-full px-2.5 ${BG[group]}`}
    >
      {label}
    </span>
  );
}
