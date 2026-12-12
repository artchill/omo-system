"use server";

import { revalidatePath } from "next/cache";
import { insertAuditLog } from "@/db/audit-log";
import { inTransaction } from "@/db/index";
import { findDuplicates, insertLead } from "@/db/leads";
import { insertSource, insertSubSource, listSources, listSourcesWithSubs } from "@/db/sources";
import { listUsers } from "@/db/users";
import { can } from "@/domain/roles";
import { requireUser } from "@/lib/auth";
import { todayISO } from "@/lib/format";
import {
  IMPORT_ROW_LIMIT,
  parseLeadWorkbook,
  type ParsedRow,
  type ParseResult,
  type RowIssue,
} from "@/lib/lead-import";

const MAX_BYTES = 8 * 1024 * 1024;

export type ImportReport = {
  ok: boolean;
  /** Every sheet in the file that could be imported. */
  sheets?: string[];
  /** Sources the import will add to Source Management. */
  newSources?: string[];
  /** Sub-sources it will add, as "Source / Sub-source". */
  newSubSources?: string[];
  /** Why the file could not be used at all. */
  fatal?: ParseResult["fatal"] | "tooBig" | "noFile" | "permissionDenied";
  sheetName?: string;
  unknownHeaders?: string[];
  rows?: ReportRow[];
  counts?: { total: number; ready: number; skipped: number; warnings: number };
  /** Set only after a real import. */
  imported?: number;
};

export type ReportRow = {
  rowNumber: number;
  name: string;
  phone: string;
  email: string;
  entryDate: string;
  issues: RowIssue[];
  /** False when an error means this row will not be created. */
  willImport: boolean;
};

/**
 * Reads the file and says what would happen. The import itself runs this same
 * function and then writes, so the preview can never describe a different
 * outcome from the one the button produces.
 */
/**
 * Every source's sub-sources by lower-cased name, switched-off ones included
 * so a name is reused rather than duplicated. Also carries source names.
 */
async function subSourceIndex() {
  const index = new Map<number, Map<string, number>>() as Map<number, Map<string, number>> & {
    names: Map<number, string>;
  };
  index.names = new Map();
  for (const s of await listSourcesWithSubs(true)) {
    index.names.set(s.id, s.name);
    index.set(s.id, new Map(s.subs.map((x) => [x.name.toLowerCase(), x.id])));
  }
  return index;
}

async function analyse(
  file: File | null,
  options: { checkExisting: boolean; sheet?: string },
) {
  if (!file || file.size === 0) return { report: { ok: false, fatal: "noFile" as const } };
  if (file.size > MAX_BYTES) return { report: { ok: false, fatal: "tooBig" as const } };

  const parsed = await parseLeadWorkbook(await file.arrayBuffer(), {
    // Inactive sources too: a deactivated source still owns its name, and the
    // import must reuse it rather than try to create a second one.
    sources: (await listSources(true)).map((s) => ({ id: s.id, name: s.name })),
    members: (await listUsers())
      .filter((u) => u.active === 1)
      .map((u) => ({ id: u.id, name: u.name, role: u.role })),
  }, options.sheet);

  if (parsed.fatal) return { report: { ok: false, fatal: parsed.fatal } };

  const rows: ReportRow[] = [];
  const keep: ParsedRow[] = [];

  for (const row of parsed.rows) {
    const issues = [...row.issues];

    // A lead already in the system is a warning, not an error: the team does
    // get the same person through two channels, and the duplicate flag on the
    // list is how they handle it. It is reported so a re-run of the same file
    // is obvious at a glance.
    if (options.checkExisting) {
      const { lead } = row;
      if (lead.phone || lead.email || lead.line_id) {
        const existing = await findDuplicates(lead.email, lead.phone, lead.line_id);
        if (existing.length > 0) {
          issues.push({
            level: "warning",
            column: "row",
            code: "duplicateInSystem",
            value: existing[0].name,
          });
        }
      }
    }

    const willImport = !issues.some((i) => i.level === "error");
    rows.push({
      rowNumber: row.rowNumber,
      name: row.lead.name,
      phone: row.lead.phone,
      email: row.lead.email,
      entryDate: row.lead.entry_date,
      issues,
      willImport,
    });
    if (willImport) keep.push(row);
  }

  // Sub-sources are matched within the row's own source, so "其他" under one
  // source never counts as "其他" under another. One the source lacks is
  // created on import, like a missing source — listed here first.
  const known = await subSourceIndex();
  const newSubs = new Map<string, string>(); // key → "Source / Sub"
  for (const { lead } of keep) {
    if (!lead.sub_source_name) continue;
    const sourceKey = lead.new_source ? `new:${lead.new_source.toLowerCase()}` : `id:${lead.source_id}`;
    const subKey = `${sourceKey}|${lead.sub_source_name.toLowerCase()}`;
    const exists = lead.source_id && known.get(lead.source_id)?.has(lead.sub_source_name.toLowerCase());
    if (!exists && !newSubs.has(subKey)) {
      const sourceName = lead.new_source ?? known.names.get(lead.source_id!) ?? "";
      newSubs.set(subKey, `${sourceName} / ${lead.sub_source_name}`);
    }
  }

  const report: ImportReport = {
    ok: true,
    sheets: parsed.sheets,
    newSubSources: [...newSubs.values()],
    // Only names a kept row uses: the import creates nothing for a skipped
    // row, and the preview must not promise what the import won't do.
    newSources: parsed.newSources.filter((name) =>
      keep.some((r) => r.lead.new_source?.toLowerCase() === name.toLowerCase()),
    ),
    sheetName: parsed.sheetName,
    unknownHeaders: parsed.unknownHeaders,
    rows,
    counts: {
      total: rows.length,
      ready: keep.length,
      skipped: rows.length - keep.length,
      warnings: rows.filter((r) => r.willImport && r.issues.length > 0).length,
    },
  };
  return { report, keep };
}

export async function previewImportAction(formData: FormData): Promise<ImportReport> {
  const user = await requireUser();
  if (!can(user.role, "leads.import")) return { ok: false, fatal: "permissionDenied" };

  const { report } = await analyse(formData.get("file") as File | null, {
    checkExisting: formData.get("checkExisting") === "1",
    sheet: String(formData.get("sheet") ?? "") || undefined,
  });
  return report;
}

export async function runImportAction(formData: FormData): Promise<ImportReport> {
  const user = await requireUser();
  if (!can(user.role, "leads.import")) return { ok: false, fatal: "permissionDenied" };

  const { report, keep } = await analyse(formData.get("file") as File | null, {
    checkExisting: formData.get("checkExisting") === "1",
    sheet: String(formData.get("sheet") ?? "") || undefined,
  });
  if (!report.ok || !keep) return report;
  if (keep.length > IMPORT_ROW_LIMIT) return { ok: false, fatal: "tooManyRows" };

  const imported = await inTransaction(async () => {
    // Sources first, so every lead can point at one. Only names used by a row
    // that is actually being imported are created — a skipped row must not
    // leave a source behind.
    const created = new Map<string, number>();
    for (const row of keep) {
      const name = row.lead.new_source;
      if (!name || created.has(name.toLowerCase())) continue;
      const id = await insertSource(name, "");
      created.set(name.toLowerCase(), id);
      await insertAuditLog({
        user_id: user.id,
        entity: "source",
        action: "create",
        changes: { id, name, grade: "", via: "import" },
      });
    }

    // Then sub-sources, under the source each row ends up with.
    const subs = await subSourceIndex();
    const subId = async (sourceId: number | undefined, name: string | undefined) => {
      if (!sourceId || !name) return undefined;
      const bySource = subs.get(sourceId) ?? new Map<string, number>();
      const found = bySource.get(name.toLowerCase());
      if (found) return found;
      const id = await insertSubSource(sourceId, name);
      bySource.set(name.toLowerCase(), id);
      subs.set(sourceId, bySource);
      await insertAuditLog({
        user_id: user.id,
        entity: "source",
        action: "update",
        changes: { id: sourceId, subs: { added: [name] }, via: "import" },
      });
      return id;
    };

    let n = 0;
    for (const { lead: { new_source, sub_source_name, ...lead }, rowNumber } of keep) {
      const row = { lead, rowNumber };
      const sourceId = new_source ? created.get(new_source.toLowerCase()) : row.lead.source_id;
      const id = await insertLead({
        ...row.lead,
        source_id: sourceId,
        sub_source_id: await subId(sourceId, sub_source_name),
        // Every lead needs a date; a file without one means "arrived today".
        entry_date: row.lead.entry_date || todayISO(),
      });
      await insertAuditLog({
        user_id: user.id,
        lead_id: id,
        entity: "lead",
        action: "import",
        changes: { name: row.lead.name, row: row.rowNumber },
      });
      n += 1;
    }
    return n;
  });

  revalidatePath("/leads");
  revalidatePath("/admin/sources");
  return { ...report, imported };
}
