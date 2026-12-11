"use client";

import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { DateRangePicker } from "@/app/leads/DateRangePicker";
import { DASHBOARD_PRESETS, type DashboardPreset } from "@/lib/dashboard-range";

interface Props {
  preset: DashboardPreset;
  from: string;
  to: string;
}

/**
 * The dashboard's period. Every number on the page follows it. Kept in the
 * address, so a refresh, back/forward or a shared link shows the same period.
 */
export function DashboardRange({ preset, from, to }: Props) {
  const t = useTranslations("Dashboard.range");
  const tl = useTranslations("Leads");
  const tc = useTranslations("Common");
  const locale = useLocale();
  const router = useRouter();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  const go = (qs: string) => startTransition(() => router.push(`/?${qs}`));

  return (
    <div className="flex flex-wrap items-center gap-2">
      <select
        value={preset}
        disabled={pending}
        aria-label={t("label")}
        onChange={(e) => {
          const next = e.target.value as DashboardPreset;
          if (next === "custom") setPickerOpen(true);
          else go(`range=${next}`);
        }}
        className="rounded-xl border border-edge bg-surface px-3 py-2 text-sm text-foreground focus:border-accent focus:outline-none disabled:opacity-60"
      >
        {DASHBOARD_PRESETS.map((p) => (
          <option key={p} value={p}>
            {t(p)}
          </option>
        ))}
      </select>

      <button
        type="button"
        onClick={() => setPickerOpen(true)}
        className="rounded-xl border border-edge px-3 py-2 text-sm tabular-nums text-muted transition-colors hover:border-accent/60 hover:text-foreground"
        title={t("pick")}
      >
        {from === to ? from : `${from} – ${to}`}
        <span aria-hidden className="ml-2">✎</span>
      </button>

      {pickerOpen && (
        <DateRangePicker
          from={from}
          to={to}
          locale={locale}
          labels={{
            pickStart: tl("pickStart"),
            pickEnd: tl("pickEnd"),
            selectedRange: tl("selectedRange"),
            clearRange: tl("clearRange"),
            save: tc("save"),
            cancel: tc("cancel"),
          }}
          onClose={() => setPickerOpen(false)}
          onApply={(f, tt) => {
            setPickerOpen(false);
            // Cleared in the picker: back to the default period.
            if (!f) return go("");
            go(`range=custom&from=${f}&to=${tt || f}`);
          }}
        />
      )}
    </div>
  );
}
