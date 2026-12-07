import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Shell } from "@/components/Header";
import { Icon } from "@/components/Icon";
import { requirePermission } from "@/lib/auth";
import { headersFor, LEAD_COLUMNS } from "@/lib/lead-columns";
import { IMPORT_ROW_LIMIT } from "@/lib/lead-import";
import { ImportClient } from "./ImportClient";

export default async function ImportLeadsPage() {
  await requirePermission("leads.import");
  const ti = await getTranslations("Leads.import");

  return (
    <Shell title={ti("title")} subtitle={ti("subtitle")}>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <Link href="/leads" className="btn btn-ghost text-xs">
          ← {ti("backToLeads")}
        </Link>
        {/*
          A plain anchor, not <Link>: this route returns a file. The client
          router would try to fetch a page payload for it and the download
          would never start.
        */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/leads/export?template=1" className="btn btn-ghost text-xs">
          <Icon name="download" />
          {ti("template")}
        </a>
      </div>

      <ImportClient />

      {/* ── What the file needs to look like ── */}
      <details className="glass mt-6 p-5 text-sm">
        <summary className="cursor-pointer select-none font-medium">
          {ti("helpTitle")}
        </summary>
        <div className="mt-4 space-y-3 text-muted">
          <p>{ti("helpIntro", { limit: IMPORT_ROW_LIMIT })}</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>{ti("helpSheet")}</li>
            <li>{ti("helpHeaders")}</li>
            <li>{ti("helpOptions")}</li>
            <li>{ti("helpStatus")}</li>
          </ul>
          <div className="overflow-x-auto">
            <table className="mt-2 w-full text-xs">
              <thead>
                <tr className="border-b border-edge text-left text-muted">
                  <th className="py-2 pr-4 font-medium">{ti("columnName")}</th>
                  <th className="py-2 font-medium">{ti("columnAccepts")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-edge">
                {LEAD_COLUMNS.map((c) => (
                  <tr key={c.key}>
                    <td className="whitespace-nowrap py-2 pr-4 text-foreground">
                      {ti(`column.${c.key}`)}
                      {c.required && <span className="ml-1 text-bad">*</span>}
                    </td>
                    <td className="py-2">{headersFor(c).join("、")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </details>
    </Shell>
  );
}
