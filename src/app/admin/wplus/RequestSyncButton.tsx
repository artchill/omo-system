"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useTransition } from "react";
import { requestSyncAction } from "./actions";

/**
 * Sync now when GitLab does the syncing: records a request, then keeps the
 * page fresh until the schedule has answered it and the new result shows.
 */
export function RequestSyncButton({ requestedAt }: { requestedAt: string | null }) {
  const t = useTranslations("Wplus");
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (!requestedAt) return;
    const timer = setInterval(() => router.refresh(), 15_000);
    return () => clearInterval(timer);
  }, [requestedAt, router]);

  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        className="btn btn-primary"
        disabled={pending || Boolean(requestedAt)}
        onClick={() => startTransition(async () => void (await requestSyncAction()))}
      >
        {requestedAt ? t("requested") : t("syncNow")}
      </button>
      <span className="text-sm text-muted" aria-live="polite">
        {requestedAt ? t("requestedHint") : t("gitlabSchedule")}
      </span>
    </div>
  );
}
