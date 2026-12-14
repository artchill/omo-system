"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { syncNowAction } from "./actions";

const ERRORS = ["notConfigured", "unauthorized", "network", "busy", "failed"] as const;
type ErrorCode = (typeof ERRORS)[number];

/** Runs a sync and waits for it; the page then shows the new result. */
export function SyncNowButton({ disabled }: { disabled: boolean }) {
  const t = useTranslations("Wplus");
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        className="btn btn-primary"
        disabled={disabled || pending}
        onClick={() =>
          startTransition(async () => {
            setError(null);
            const result = await syncNowAction();
            if (!result.ok) setError(result.error ?? "failed");
          })
        }
      >
        {pending ? t("syncing") : t("syncNow")}
      </button>
      {pending && <span className="text-sm text-muted">{t("syncingHint")}</span>}
      {error && !pending && (
        <span role="alert" className="text-sm text-bad">
          {t(`errors.${ERRORS.includes(error as ErrorCode) ? (error as ErrorCode) : "failed"}`)}
        </span>
      )}
    </div>
  );
}
