import { getLocale, getTranslations } from "next-intl/server";
import { listLeads, type LeadListRow } from "@/db/leads";
import { AGE_GROUPS, LEARNING_NEEDS, optionLabel, STUDENT_TYPES } from "@/domain/enums";
import { can } from "@/domain/roles";
import { requirePermission } from "@/lib/auth";
import { buildLeadWorkbook, type ExportLocale, type ExportRow } from "@/lib/lead-export";
import { buildLeadFilter } from "@/lib/lead-filter";
import { todayISO } from "@/lib/format";

/** A guard, not a page size: the list is filtered before it reaches here. */
const EXPORT_LIMIT = 20000;

export async function GET(request: Request) {
  const user = await requirePermission("leads.view");
  // The same rows the list shows: an assistant exports their own leads only,
  // whatever filters the address carries.
  const ownOnly = !can(user.role, "leads.view_all");

  const url = new URL(request.url);
  const params = Object.fromEntries(url.searchParams.entries());
  const template = params.template === "1";

  const [locale, t, ts, tAge, tNeed, tStudent] = await Promise.all([
    getLocale(),
    getTranslations("Leads"),
    getTranslations("LeadStatus"),
    getTranslations("AgeGroup"),
    getTranslations("LearningNeed"),
    getTranslations("StudentType"),
  ]);
  const exportLocale: ExportLocale = locale === "en" ? "en" : "zh-Hant";

  /** Codes become labels here, because the file is read by people. */
  const toExportRow = (l: LeadListRow): ExportRow => ({
    name: l.name,
    phone: l.phone,
    email: l.email,
    line_id: l.line_id,
    source: l.source_name ?? "",
    sub_source: l.sub_source_name ?? "",
    assistant: l.assistant_name ?? "",
    sales: l.sales_name ?? "",
    entry_date: l.entry_date,
    entry_time: l.entry_time,
    age_group: optionLabel(tAge as (k: string) => string, AGE_GROUPS, l.age_group, ""),
    need: optionLabel(tNeed as (k: string) => string, LEARNING_NEEDS, l.need, ""),
    student_type: optionLabel(tStudent as (k: string) => string, STUDENT_TYPES, l.student_type, ""),
    expected_depart: l.expected_depart ?? "",
    expected_weeks: l.expected_weeks === null ? "" : String(l.expected_weeks),
    next_contact: l.next_contact ?? "",
    season: l.season === "peak" || l.season === "off" ? t(`season.${l.season}`) : "",
    lead_note: l.lead_note,
    note: l.note,
    status: ts(l.status),
  });

  let rows: ExportRow[] = [];
  if (!template) {
    const { rows: leads } = await listLeads({
      ...buildLeadFilter(params),
      ...(ownOnly ? { assistantId: user.id } : {}),
      limit: EXPORT_LIMIT,
    });
    rows = leads.map(toExportRow);
  }

  const sheetName = template ? t("export.templateSheet") : t("export.sheet");
  const buffer = await buildLeadWorkbook(rows, exportLocale, sheetName);

  const base = template ? t("export.templateFile") : t("export.file");
  const filename = `${base}_${todayISO()}.xlsx`;

  return new Response(new Uint8Array(buffer), {
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      // The plain filename is for old clients; filename* carries the Chinese
      // name, which must be percent-encoded to survive a header.
      "Content-Disposition": `attachment; filename="leads_${todayISO()}.xlsx"; filename*=UTF-8''${encodeURIComponent(filename)}`,
      "Cache-Control": "no-store",
    },
  });
}
