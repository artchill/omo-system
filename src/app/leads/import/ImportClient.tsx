"use client";

import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { Icon } from "@/components/Icon";
import type { LeadColumnKey } from "@/lib/lead-columns";
import type { ImportReport, ReportRow } from "./actions";
import { previewImportAction, runImportAction } from "./actions";

export type ImportLabels = {
  choose: string;
  chosen: string;
  preview: string;
  checkExisting: string;
  analysing: string;
  importing: string;
  importButton: string;
  startOver: string;
  done: string;
  backToLeads: string;
  sheet: string;
  ignoredColumns: string;
  summaryTotal: string;
  summaryReady: string;
  summarySkipped: string;
  summaryWarnings: string;
  row: string;
  name: string;
  contact: string;
  entryDate: string;
  problems: string;
  noProblems: string;
  skipped: string;
  showAll: string;
  showProblems: string;
  more: string;
  /** Keyed by issue code, each taking a {value}. */
  issues: Record<string, string>;
  /** Column header by key, for naming where an issue came from. */
  columns: Record<string, string>;
  fatal: Record<string, string>;
};

function Issue({
  issue,
  labels,
}: {
  issue: ReportRow["issues"][number];
  labels: ImportLabels;
}) {
  const column =
    issue.column === "row" ? "" : labels.columns[issue.column as LeadColumnKey] ?? issue.column;
  const text = (labels.issues[issue.code] ?? issue.code)
    .replace("{value}", issue.value ?? "")
    .replace("{column}", column);
  return (
    <li className="flex items-start gap-1.5">
      <span
        className={`mt-1.5 size-1.5 shrink-0 rounded-full ${issue.level === "error" ? "bg-bad" : "bg-warn"}`}
      />
      <span className={issue.level === "error" ? "text-bad" : ""}>{text}</span>
    </li>
  );
}

const PREVIEW_ROWS = 300;

export function ImportClient({ labels }: { labels: ImportLabels }) {
  const [file, setFile] = useState<File | null>(null);
  const [checkExisting, setCheckExisting] = useState(true);
  const [report, setReport] = useState<ImportReport | null>(null);
  const [finished, setFinished] = useState(false);
  const [onlyProblems, setOnlyProblems] = useState(false);
  const [pending, startTransition] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);

  const send = (
    action: typeof previewImportAction,
    then: (r: ImportReport) => void,
  ) => {
    if (!file) return;
    const fd = new FormData();
    fd.set("file", file);
    fd.set("checkExisting", checkExisting ? "1" : "0");
    startTransition(async () => then(await action(fd)));
  };

  const reset = () => {
    setFile(null);
    setReport(null);
    setFinished(false);
    if (inputRef.current) inputRef.current.value = "";
  };

  const rows = report?.rows ?? [];
  const matching = onlyProblems ? rows.filter((r) => r.issues.length > 0) : rows;
  // The counts above cover every row; the table is only how you read them, and
  // a few thousand of them would make the page crawl for no extra information.
  const shown = matching.slice(0, PREVIEW_ROWS);
  const hidden = matching.length - shown.length;

  return (
    <div className="space-y-5">
      {/* ── Step 1: pick a file ── */}
      {!finished && (
        <div className="glass p-5">
          <div className="flex flex-wrap items-center gap-3">
            <input
              ref={inputRef}
              type="file"
              accept=".xlsx,.xlsm,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={(e) => {
                setFile(e.target.files?.[0] ?? null);
                setReport(null);
              }}
              className="field max-w-sm cursor-pointer file:mr-3 file:cursor-pointer file:rounded-md file:border-0 file:bg-surface-strong file:px-3 file:py-1 file:text-xs file:text-foreground"
            />
            <button
              type="button"
              disabled={!file || pending}
              onClick={() => send(previewImportAction, setReport)}
              className="btn btn-primary disabled:opacity-40"
            >
              {pending && !report ? labels.analysing : labels.preview}
            </button>
          </div>

          <label className="mt-4 flex cursor-pointer select-none items-center gap-2.5 text-sm">
            <input
              type="checkbox"
              className="size-4 rounded accent-[var(--accent-to)]"
              checked={checkExisting}
              onChange={(e) => {
                setCheckExisting(e.target.checked);
                setReport(null);
              }}
            />
            {labels.checkExisting}
          </label>
        </div>
      )}

      {/* ── Something was wrong with the file itself ── */}
      {report && !report.ok && (
        <p role="alert" className="rounded-xl border border-bad/40 bg-bad/10 px-4 py-3 text-sm text-bad">
          {labels.fatal[report.fatal ?? "unreadable"] ?? labels.fatal.unreadable}
        </p>
      )}

      {/* ── Step 2: what would happen ── */}
      {report?.ok && report.counts && (
        <>
          {finished && (
            <p role="status" className="rounded-xl border border-good/40 bg-good/10 px-4 py-3 text-sm text-good">
              {labels.done.replace("{count}", String(report.imported ?? 0))}
            </p>
          )}

          <div className="glass p-5">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
              <span className="text-muted">
                {labels.sheet}: <span className="text-foreground">{report.sheetName}</span>
              </span>
              <span>{labels.summaryTotal.replace("{count}", String(report.counts.total))}</span>
              <span className="text-good">
                {labels.summaryReady.replace("{count}", String(report.counts.ready))}
              </span>
              {report.counts.warnings > 0 && (
                <span className="text-warn">
                  {labels.summaryWarnings.replace("{count}", String(report.counts.warnings))}
                </span>
              )}
              {report.counts.skipped > 0 && (
                <span className="text-bad">
                  {labels.summarySkipped.replace("{count}", String(report.counts.skipped))}
                </span>
              )}
            </div>

            {report.unknownHeaders && report.unknownHeaders.length > 0 && (
              <p className="mt-3 text-xs text-muted">
                {labels.ignoredColumns}: {report.unknownHeaders.join("、")}
              </p>
            )}

            <div className="mt-5 flex flex-wrap items-center gap-3">
              {!finished ? (
                <>
                  <button
                    type="button"
                    disabled={pending || report.counts.ready === 0}
                    onClick={() =>
                      send(runImportAction, (r) => {
                        setReport(r);
                        if (r.ok) setFinished(true);
                      })
                    }
                    className="btn btn-primary disabled:opacity-40"
                  >
                    {pending
                      ? labels.importing
                      : labels.importButton.replace("{count}", String(report.counts.ready))}
                  </button>
                  <button type="button" onClick={reset} className="btn btn-ghost">
                    {labels.startOver}
                  </button>
                </>
              ) : (
                <>
                  <Link href="/leads" className="btn btn-primary">
                    {labels.backToLeads}
                  </Link>
                  <button type="button" onClick={reset} className="btn btn-ghost">
                    {labels.startOver}
                  </button>
                </>
              )}

              {rows.some((r) => r.issues.length > 0) && (
                <button
                  type="button"
                  onClick={() => setOnlyProblems((v) => !v)}
                  className="btn btn-ghost text-xs"
                >
                  {onlyProblems ? labels.showAll : labels.showProblems}
                </button>
              )}
            </div>
          </div>

          {/* ── Row by row ── */}
          <div className="glass relative overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-edge text-left text-xs font-medium uppercase tracking-wider text-muted">
                  <th className="w-16 px-4 py-3">{labels.row}</th>
                  <th className="px-4 py-3">{labels.name}</th>
                  <th className="px-4 py-3">{labels.contact}</th>
                  <th className="w-28 px-4 py-3">{labels.entryDate}</th>
                  <th className="px-4 py-3">{labels.problems}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-edge">
                {shown.map((r) => (
                  <tr key={r.rowNumber} className={r.willImport ? "" : "bg-bad/5"}>
                    <td className="px-4 py-3 text-xs tabular-nums text-muted">{r.rowNumber}</td>
                    <td className="px-4 py-3">
                      <span className={r.willImport ? "" : "text-muted line-through"}>
                        {r.name || "—"}
                      </span>
                      {!r.willImport && (
                        <span className="ml-2 text-[0.65rem] font-medium text-bad">
                          {labels.skipped}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-muted">
                      <div>{r.phone || "—"}</div>
                      <div className="truncate">{r.email}</div>
                    </td>
                    <td className="px-4 py-3 text-xs tabular-nums text-muted">
                      {r.entryDate || "—"}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {r.issues.length === 0 ? (
                        <span className="inline-flex items-center gap-1.5 text-good">
                          <Icon name="check" />
                          {labels.noProblems}
                        </span>
                      ) : (
                        <ul className="space-y-1">
                          {r.issues.map((issue, i) => (
                            <Issue key={i} issue={issue} labels={labels} />
                          ))}
                        </ul>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {hidden > 0 && (
              <p className="border-t border-edge px-4 py-3 text-xs text-muted">
                {labels.more.replace("{count}", String(hidden))}
              </p>
            )}
          </div>
        </>
      )}
    </div>
  );
}
