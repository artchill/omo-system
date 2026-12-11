"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { assignAssistantAction } from "./actions";

interface Props {
  leadId: number;
  leadName: string;
  /** Current assignee, which may no longer be among the options. */
  current: { id: number | null; name: string | null };
  /** Active assistants and admins. */
  options: { value: string; label: string }[];
}

/**
 * Assigns a lead's assistant straight from the list, saving on change.
 *
 * The new name shows at once and the save runs behind it; if the server
 * refuses, the previous person comes back and the control turns red, so a
 * failed save is never mistaken for a successful one.
 */
export function AssistantSelect({ leadId, leadName, current, options }: Props) {
  const t = useTranslations("Leads.assign");
  const tUsers = useTranslations("Users");
  const [value, setValue] = useState(current.id === null ? "" : String(current.id));
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();

  // Someone deactivated or moved to another role still has to show as the
  // current assignee; dropping them from the list would display "unassigned"
  // for a lead that is in fact assigned.
  const known = current.id === null || options.some((o) => o.value === String(current.id));
  const all = known
    ? options
    : [
        ...options,
        {
          value: String(current.id),
          label: `${current.name ?? "?"} (${tUsers("inactive")})`,
        },
      ];

  const change = (next: string) => {
    const previous = value;
    setValue(next);
    setFailed(false);
    startTransition(async () => {
      const result = await assignAssistantAction(leadId, next ? Number(next) : null);
      if (result.error) {
        setValue(previous);
        setFailed(true);
      }
    });
  };

  return (
    <select
      value={value}
      onChange={(e) => change(e.target.value)}
      disabled={pending}
      aria-label={t("label", { name: leadName })}
      title={failed ? t("failed") : undefined}
      aria-invalid={failed || undefined}
      className={`w-32 shrink-0 cursor-pointer truncate rounded-md border bg-surface px-2 py-1 text-xs transition-colors hover:border-accent focus:border-accent focus:outline-none disabled:cursor-wait disabled:opacity-60 ${
        failed ? "border-bad text-bad" : "border-edge"
      } ${value ? "text-foreground" : "text-muted"}`}
    >
      <option value="">{t("unassigned")}</option>
      {all.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}
