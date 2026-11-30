"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useState, useTransition } from "react";
import type { LeadStatus } from "@/domain/lead-status";
import { todayISO } from "@/lib/format";
import { DateRangePicker } from "./DateRangePicker";

type Option = { value: string; label: string };

interface Props {
  statuses: { value: LeadStatus; label: string }[];
  sources: Option[];
  assistants: Option[];
  seasons: Option[];
  stages: Option[];
  labels: Record<string, string>;
  locale: string;
}

/** Shift a YYYY-MM-DD date by whole days, in UTC so no timezone drift. */
function shiftDays(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

/**
 * 進單時間 presets. One select covers the common ranges; "custom" reveals the
 * two date inputs, which is the only time a person has to pick dates by hand.
 */
const PRESETS: { id: string; labelKey: string; range: (today: string) => { from: string; to: string } }[] = [
  { id: "today", labelKey: "rangeToday", range: (t) => ({ from: t, to: t }) },
  { id: "last7", labelKey: "rangeLast7", range: (t) => ({ from: shiftDays(t, -6), to: t }) },
  { id: "last30", labelKey: "rangeLast30", range: (t) => ({ from: shiftDays(t, -29), to: t }) },
  {
    id: "thisMonth",
    labelKey: "rangeThisMonth",
    range: (t) => ({ from: `${t.slice(0, 7)}-01`, to: t }),
  },
];

export function LeadFilters({
  statuses,
  sources,
  assistants,
  seasons,
  stages,
  labels,
  locale,
}: Props) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const router = useRouter();
  const searchParams = useSearchParams();
  const [, startTransition] = useTransition();

  const updateMany = useCallback(
    (entries: [string, string][]) => {
      const params = new URLSearchParams(searchParams.toString());
      for (const [key, value] of entries) {
        if (value) params.set(key, value);
        else params.delete(key);
      }
      params.delete("page"); // reset pagination
      startTransition(() => router.push(`/leads?${params.toString()}`));
    },
    [searchParams, router],
  );

  const update = useCallback(
    (key: string, value: string) => updateMany([[key, value]]),
    [updateMany],
  );

  const from = searchParams.get("entryFrom") ?? "";
  const to = searchParams.get("entryTo") ?? "";

  const today = todayISO();

  /*
   * Custom is held in the URL rather than inferred. Inferring it from the
   * dates alone cannot work: a custom range of today-to-today is identical
   * to the Today preset, so the select would snap back to Today and the date
   * inputs would never appear. Presets are still derived, so a shared or
   * bookmarked URL shows the right one.
   */
  const selectedRange =
    searchParams.get("range") === "custom"
      ? "custom"
      : !from && !to
        ? ""
        : (PRESETS.find((p) => {
            const r = p.range(today);
            return r.from === from && r.to === to;
          })?.id ?? "custom");

  function pickRange(id: string) {
    if (!id) {
      return updateMany([["entryFrom", ""], ["entryTo", ""], ["range", ""]]);
    }
    if (id === "custom") {
      setPickerOpen(true);
      return;
    }
    const preset = PRESETS.find((p) => p.id === id);
    if (!preset) return;
    const r = preset.range(today);
    updateMany([["entryFrom", r.from], ["entryTo", r.to], ["range", ""]]);
  }

  return (
    <div className="space-y-3">
      {/* Search */}
      <input
        type="search"
        placeholder={labels.search + "…"}
        defaultValue={searchParams.get("q") ?? ""}
        className="field w-full"
        onChange={(e) => {
          clearTimeout((window as unknown as Record<string, ReturnType<typeof setTimeout>>).__leadSearch);
          (window as unknown as Record<string, ReturnType<typeof setTimeout>>).__leadSearch = setTimeout(
            () => update("q", e.target.value),
            350,
          );
        }}
      />

      <div className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {/* Status */}
        <select
          className="field w-full"
          value={searchParams.get("status") ?? ""}
          onChange={(e) => update("status", e.target.value)}
        >
          <option value="">{labels.all} {labels.status.toLowerCase()}</option>
          {statuses.map((s) => (
            <option key={s.value} value={s.value}>{s.label}</option>
          ))}
        </select>

        {/* Stage */}
        <select
          className="field w-full"
          value={searchParams.get("stage") ?? ""}
          onChange={(e) => update("stage", e.target.value)}
        >
          <option value="">{labels.all} {labels.stage.toLowerCase()}</option>
          {stages.map((s) => (
            <option key={s.value} value={s.value}>{s.label}</option>
          ))}
        </select>

        {/* Source */}
        <select
          className="field w-full"
          value={searchParams.get("source") ?? ""}
          onChange={(e) => update("source", e.target.value)}
        >
          <option value="">{labels.all} {labels.source.toLowerCase()}</option>
          {sources.map((s) => (
            <option key={s.value} value={s.value}>{s.label}</option>
          ))}
        </select>

        {/* Assistant */}
        {assistants.length > 0 && (
          <select
            className="field w-full"
            value={searchParams.get("assistant") ?? ""}
            onChange={(e) => update("assistant", e.target.value)}
          >
            <option value="">{labels.all} {labels.assistant.toLowerCase()}</option>
            {assistants.map((a) => (
              <option key={a.value} value={a.value}>{a.label}</option>
            ))}
          </select>
        )}

        {/* Season */}
        <select
          className="field w-full"
          value={searchParams.get("season") ?? ""}
          onChange={(e) => update("season", e.target.value)}
        >
          <option value="">{labels.all} {labels.season.toLowerCase()}</option>
          {seasons.map((s) => (
            <option key={s.value} value={s.value}>{s.label}</option>
          ))}
        </select>

        {/* 進單時間 — one select, with dates only when the range is custom */}
        <select
          className="field w-full"
          value={selectedRange}
          onChange={(e) => pickRange(e.target.value)}
        >
          <option value="">{labels.rangeAll}</option>
          {PRESETS.map((p) => (
            <option key={p.id} value={p.id}>{labels[p.labelKey]}</option>
          ))}
          <option value="custom">{labels.rangeCustom}</option>
        </select>
      </div>

      {selectedRange === "custom" && (
        <button
          type="button"
          onClick={() => setPickerOpen(true)}
          className="flex items-center gap-2 rounded-xl border border-edge px-3 py-2 text-sm transition-colors hover:border-accent/60"
        >
          <span className="text-[0.7rem] uppercase tracking-wider text-muted">
            {labels.entryRange}
          </span>
          <span className="tabular-nums">
            {from ? `${from} – ${to || "…"}` : labels.pickStart}
          </span>
          <span aria-hidden className="text-muted">✎</span>
        </button>
      )}

      {pickerOpen && (
      <DateRangePicker
        from={from}
        to={to}
        locale={locale}
        labels={labels}
        onClose={() => setPickerOpen(false)}
        onApply={(f, t) => {
          setPickerOpen(false);
          updateMany([
            ["entryFrom", f],
            ["entryTo", t],
            ["range", f ? "custom" : ""],
          ]);
        }}
      />
      )}
    </div>
  );
}
