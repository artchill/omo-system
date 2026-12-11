"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useRef, useState, useTransition } from "react";
import { Icon } from "@/components/Icon";
import type { LeadColumnKey } from "@/lib/lead-columns";
import type { ImportReport, ReportRow } from "./actions";
import { previewImportAction, runImportAction } from "./actions";

/**
 * The counts above cover every row; the table is only how you read them, and
 * a few thousand rows would make the page crawl for no extra information.
 */
const PREVIEW_ROWS = 300;

/**
 * Messages are read here rather than handed down as finished strings.
 *
 * Several of them carry a count or a value, and next-intl fills those in at
 * the moment it is asked for the message. Passing the raw "{count} rows read"
 * out to be patched up by hand instead makes it a formatting error, which
 * renders as the key path — visible in dev, silently fine in a production
 * build, which is a difference worth never relying on. The provider in the
 * root layout puts the same messages on this side, so the component asks for
 * what it needs with the numbers already in hand.
 */
function Issue({ issue }: { issue: ReportRow["issues"][number] }) {
  const t = useTranslations("Leads.import");
  const column =
    issue.column === "row" ? "" : t(`column.${issue.column as LeadColumnKey}`);
  return (
    <li className="flex items-start gap-1.5">
      <span
        className={`mt-1.5 size-1.5 shrink-0 rounded-full ${issue.level === "error" ? "bg-bad" : "bg-warn"}`}
      />
      <span className={issue.level === "error" ? "text-bad" : ""}>
        {t(`issue.${issue.code}`, { value: issue.value ?? "", column })}
      </span>
    </li>
  );
}

export function ImportClient() {
  const t = useTranslations("Leads.import");
  const tl = useTranslations("Leads");

  const [file, setFile] = useState<File | null>(null);
  const [checkExisting, setCheckExisting] = useState(true);
  const [report, setReport] = useState<ImportReport | null>(null);
  const [finished, setFinished] = useState(false);
  const [onlyProblems, setOnlyProblems] = useState(false);
  /** "" means let the server pick; set once the person switches sheets. */
  const [sheet, setSheet] = useState("");
  const [pending, startTransition] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);

  const send = (
    action: typeof previewImportAction,
    then: (r: ImportReport) => void,
    sheetName = sheet,
  ) => {
    if (!file) return;
    const fd = new FormData();
    fd.set("file", file);
    fd.set("checkExisting", checkExisting ? "1" : "0");
    // Always the sheet the preview showed, so Import reads exactly that one.
    fd.set("sheet", sheetName || report?.sheetName || "");
    startTransition(async () => then(await action(fd)));
  };

  const reset = () => {
    setFile(null);
    setSheet("");
    setReport(null);
    setFinished(false);
    if (inputRef.current) inputRef.current.value = "";
  };

  const rows = report?.rows ?? [];
  const matching = onlyProblems ? rows.filter((r) => r.issues.length > 0) : rows;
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
                setSheet("");
                setReport(null);
              }}
              className="field max-w-sm cursor-pointer file:mr-3 file:cursor-pointer file:rounded-md file:border-0 file:bg-surface-strong file:px-3 file:py-1 file:text-xs file:text-foreground"
            />
            <button
              type="button"
              disabled={!file || pending}
              onClick={() => send(previewImportAction, setReport, "")}
              className="btn btn-primary disabled:opacity-40"
            >
              {pending && !report ? t("analysing") : t("preview")}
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
            {t("checkExisting")}
          </label>
        </div>
      )}

      {/* ── Something was wrong with the file itself ── */}
      {report && !report.ok && (
        <p role="alert" className="rounded-xl border border-bad/40 bg-bad/10 px-4 py-3 text-sm text-bad">
          {t(`fatal.${report.fatal ?? "unreadable"}`)}
        </p>
      )}

      {/* ── Step 2: what would happen ── */}
      {report?.ok && report.counts && (
        <>
          {finished && (
            <p role="status" className="rounded-xl border border-good/40 bg-good/10 px-4 py-3 text-sm text-good">
              {t("done", { count: report.imported ?? 0 })}
            </p>
          )}

          <div className="glass p-5">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
              {report.sheets && report.sheets.length > 1 && !finished ? (
                <label className="flex items-center gap-2 text-muted">
                  {t("sheet")}:
                  <select
                    value={report.sheetName}
                    disabled={pending}
                    onChange={(e) => {
                      setSheet(e.target.value);
                      send(previewImportAction, setReport, e.target.value);
                    }}
                    className="rounded-md border border-edge bg-surface px-2 py-1 text-sm text-foreground focus:border-accent focus:outline-none"
                  >
                    {report.sheets.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <span className="text-muted">
                  {t("sheet")}: <span className="text-foreground">{report.sheetName}</span>
                </span>
              )}
              <span>{t("summaryTotal", { count: report.counts.total })}</span>
              <span className="text-good">
                {t("summaryReady", { count: report.counts.ready })}
              </span>
              {report.counts.warnings > 0 && (
                <span className="text-warn">
                  {t("summaryWarnings", { count: report.counts.warnings })}
                </span>
              )}
              {report.counts.skipped > 0 && (
                <span className="text-bad">
                  {t("summarySkipped", { count: report.counts.skipped })}
                </span>
              )}
            </div>

            {report.newSources && report.newSources.length > 0 && (
              <p className="mt-3 text-sm">
                <span className="text-muted">
                  {finished ? t("newSourcesAdded") : t("newSources")}
                </span>{" "}
                {report.newSources.map((name) => (
                  <span key={name} className="tone tone-sky mr-1.5 inline-block rounded-full px-2.5">
                    {name}
                  </span>
                ))}
              </p>
            )}

            {report.newSubSources && report.newSubSources.length > 0 && (
              <p className="mt-3 text-sm">
                <span className="text-muted">
                  {finished ? t("newSubSourcesAdded") : t("newSubSources")}
                </span>{" "}
                {report.newSubSources.map((name) => (
                  <span key={name} className="tone tone-violet mr-1.5 inline-block rounded-full px-2.5">
                    {name}
                  </span>
                ))}
              </p>
            )}

            {report.unknownHeaders && report.unknownHeaders.length > 0 && (
              <p className="mt-3 text-xs text-muted">
                {t("ignoredColumns")}: {report.unknownHeaders.join("、")}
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
                      ? t("importing")
                      : t("importButton", { count: report.counts.ready })}
                  </button>
                  <button type="button" onClick={reset} className="btn btn-ghost">
                    {t("startOver")}
                  </button>
                </>
              ) : (
                <>
                  <Link href="/leads" className="btn btn-primary">
                    {t("backToLeads")}
                  </Link>
                  <button type="button" onClick={reset} className="btn btn-ghost">
                    {t("startOver")}
                  </button>
                </>
              )}

              {rows.some((r) => r.issues.length > 0) && (
                <button
                  type="button"
                  onClick={() => setOnlyProblems((v) => !v)}
                  className="btn btn-ghost text-xs"
                >
                  {onlyProblems ? t("showAll") : t("showProblems")}
                </button>
              )}
            </div>
          </div>

          {/* ── Row by row ── */}
          <div className="glass relative overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-edge text-left text-xs font-medium uppercase tracking-wider text-muted">
                  <th className="w-16 px-4 py-3">{t("row")}</th>
                  <th className="px-4 py-3">{tl("name")}</th>
                  <th className="px-4 py-3">{t("contact")}</th>
                  <th className="w-28 px-4 py-3">{tl("entryDate")}</th>
                  <th className="px-4 py-3">{t("problems")}</th>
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
                          {t("skipped")}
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
                          {t("noProblems")}
                        </span>
                      ) : (
                        <ul className="space-y-1">
                          {r.issues.map((issue, i) => (
                            <Issue key={i} issue={issue} />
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
                {t("more", { count: hidden })}
              </p>
            )}
          </div>
        </>
      )}
    </div>
  );
}
