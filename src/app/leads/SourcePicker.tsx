"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

export type SubSourceOption = { value: string; label: string; sourceId: string };

interface Props {
  sources: { value: string; label: string }[];
  subSources: SubSourceOption[];
  defaultSource?: string;
  defaultSub?: string;
  /** The lead's own sub-source, kept selectable even if since switched off. */
  current?: SubSourceOption | null;
}

/**
 * Source and sub-source, side by side. The sub-source list is the chosen
 * source's own, and choosing another source clears a sub-source that no
 * longer belongs — the server checks the pair again on save.
 */
export function SourcePicker({ sources, subSources, defaultSource = "", defaultSub = "", current }: Props) {
  const t = useTranslations("Leads");
  const [source, setSource] = useState(defaultSource);
  const [sub, setSub] = useState(defaultSub);

  const all = current && !subSources.some((s) => s.value === current.value)
    ? [...subSources, current]
    : subSources;
  const options = all.filter((s) => s.sourceId === source);

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <label className="block min-w-0">
        <span className="mb-1 block text-xs text-muted">{t("source")}</span>
        <select
          name="source_id"
          value={source}
          onChange={(e) => {
            const next = e.target.value;
            setSource(next);
            if (!all.some((s) => s.value === sub && s.sourceId === next)) setSub("");
          }}
          className="field w-full"
        >
          <option value="">—</option>
          {sources.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
      </label>
      <label className="block min-w-0">
        <span className="mb-1 block text-xs text-muted">{t("subSource")}</span>
        <select
          name="sub_source_id"
          value={sub}
          onChange={(e) => setSub(e.target.value)}
          disabled={options.length === 0}
          className="field w-full disabled:opacity-50"
        >
          <option value="">—</option>
          {options.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
