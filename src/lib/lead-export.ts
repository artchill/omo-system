/**
 * Writes the lead list to an Excel file.
 *
 * The columns are the import columns, in the import order, so a file that
 * comes out of here can be edited and brought back in. Options are written as
 * labels rather than codes, because the file is read by people; import accepts
 * both, so nothing is lost by being readable.
 */
import ExcelJS from "exceljs";
import { LEAD_COLUMNS, STATUS_HEADER, type LeadColumnKey } from "./lead-columns";

export type ExportLocale = "zh-Hant" | "en";

/** One row's text, already translated by the caller. */
export type ExportRow = Partial<Record<LeadColumnKey, string>> & {
  status?: string;
};

const HEADER_FILL = "FF0F172A";
const HEADER_FONT = "FFFFFFFF";

export async function buildLeadWorkbook(
  rows: ExportRow[],
  locale: ExportLocale,
  sheetName: string,
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.created = new Date();
  const sheet = workbook.addWorksheet(sheetName);

  const columns = [
    ...LEAD_COLUMNS.map((c) => ({
      key: c.key as string,
      header: c.header[locale],
      width: c.width,
    })),
    { key: "status", header: STATUS_HEADER[locale], width: 12 },
  ];
  sheet.columns = columns;

  const header = sheet.getRow(1);
  header.font = { bold: true, color: { argb: HEADER_FONT } };
  header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEADER_FILL } };
  header.alignment = { vertical: "middle" };
  header.height = 22;

  for (const row of rows) {
    // Text everywhere: a phone number such as +886926336781 must not become a
    // number, and 0912... must keep its leading zero.
    sheet.addRow(
      Object.fromEntries(columns.map((c) => [c.key, (row as Record<string, string>)[c.key] ?? ""])),
    );
  }

  sheet.views = [{ state: "frozen", ySplit: 1 }];
  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: Math.max(sheet.rowCount, 1), column: columns.length },
  };

  const out = await workbook.xlsx.writeBuffer();
  return Buffer.from(out);
}

/** The same workbook with no rows — the blank form to fill in and import. */
export function templateRows(): ExportRow[] {
  return [];
}
