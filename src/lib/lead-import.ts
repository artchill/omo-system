/**
 * Reads a lead spreadsheet into rows the create path can accept.
 *
 * Deliberately free of database access: it is handed the source and member
 * names that exist and returns plain data plus a list of what it could not
 * make sense of. That keeps it unit-testable, and it lets the preview and the
 * real import run the exact same code over the exact same file — the preview
 * is only this function with nothing written at the end.
 *
 * Nothing here throws on bad content. A cell it cannot read becomes an issue
 * attached to its row, so one malformed line can never cost the other 55.
 */
import ExcelJS from "exceljs";
import {
  buildHeaderIndex,
  normalizeHeader,
  type LeadColumnKey,
} from "./lead-columns";
import {
  AGE_GROUP_LOOKUP,
  lookupOption,
  NEED_LOOKUP,
  SEASON_LOOKUP,
  STUDENT_TYPE_LOOKUP,
} from "./lead-option-labels";

export const IMPORT_ROW_LIMIT = 2000;

export type IssueCode =
  | "missingName"
  | "unknownSource"
  | "unknownAssistant"
  | "unknownSales"
  | "notAssistant"
  | "notSales"
  | "badDate"
  | "badTime"
  | "badWeeks"
  | "unknownOption"
  | "tooLong"
  | "duplicateInFile"
  | "duplicateInSystem";

export type RowIssue = {
  level: "error" | "warning";
  /** Which column it came from, for the preview table. */
  column: LeadColumnKey | "row";
  code: IssueCode;
  /** What was in the cell, echoed back so the fix is obvious. */
  value?: string;
};

/** Exactly the shape insertLead wants, built only from cells we understood. */
export type ImportedLead = {
  name: string;
  phone: string;
  email: string;
  line_id: string;
  source_id?: number;
  sub_source: string;
  assistant_id?: number;
  sales_id?: number;
  entry_date: string;
  entry_time: string;
  age_group: string;
  need: string;
  student_type: string;
  expected_depart?: string;
  expected_weeks?: number;
  next_contact?: string;
  season: string;
  lead_note: string;
  note: string;
};

export type ParsedRow = {
  /** Row number in the sheet as Excel shows it, so a fix is easy to find. */
  rowNumber: number;
  lead: ImportedLead;
  issues: RowIssue[];
};

export type ParseResult = {
  sheetName: string;
  /** Headers present in the file that no column claims. Ignored, not fatal. */
  unknownHeaders: string[];
  /** Columns we know about that this file does not have. */
  missingColumns: LeadColumnKey[];
  rows: ParsedRow[];
  /** Set when the file itself is unusable; rows is then empty. */
  fatal?: "noSheet" | "noHeader" | "empty" | "tooManyRows" | "unreadable";
};

export type Member = { id: number; name: string; role: string };

export type ImportLookups = {
  /** Source names exactly as the admin spelled them. */
  sources: { id: number; name: string }[];
  members: Member[];
};

// ── Cell reading ──────────────────────────────────────────────────

type RichText = { richText: { text: string }[] };
type Hyperlink = { text?: string; hyperlink?: string };
type Formula = { result?: unknown };

/**
 * One cell, as text. ExcelJS hands back a different shape depending on how
 * the cell was authored — a typed string, a link, coloured rich text, or a
 * formula — and all of them read as plain text to the person who made it.
 */
function cellText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value.trim();
  if (typeof value === "number") return String(value);
  if (typeof value === "boolean") return value ? "TRUE" : "FALSE";
  if (value instanceof Date) return dateCellText(value);
  if (typeof value === "object") {
    const v = value as RichText & Hyperlink & Formula;
    if (Array.isArray(v.richText)) {
      return v.richText.map((part) => part.text).join("").trim();
    }
    if (typeof v.text === "string") return v.text.trim();
    if ("result" in v) return cellText(v.result);
    if (typeof v.hyperlink === "string") return v.hyperlink.trim();
  }
  return String(value).trim();
}

/**
 * A date-only Excel cell arrives as midnight UTC, so read it back in UTC.
 * Reading it in Taipei time would show the previous day for every single row.
 */
function dateCellText(d: Date): string {
  if (Number.isNaN(d.getTime())) return "";
  const iso = d.toISOString();
  // A time-of-day cell has no real date — Excel anchors it to 1899-12-30.
  return iso.startsWith("1899-") || iso.startsWith("1900-")
    ? iso.slice(11, 16)
    : iso.slice(0, 10);
}

// ── Value parsing ─────────────────────────────────────────────────

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Accepts 2026-12-07, 2026/12/7 and Excel's own date cells. */
function parseDate(raw: string): string | null {
  if (!raw) return "";
  const text = raw.replace(/[./]/g, "-").replace(/\s.*$/, "");
  const parts = text.split("-");
  if (parts.length !== 3) return null;
  const [y, m, d] = parts;
  const padded = `${y.padStart(4, "0")}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  if (!ISO_DATE.test(padded)) return null;
  // Reject a day that does not exist rather than let it roll into next month.
  const probe = new Date(`${padded}T00:00:00Z`);
  return probe.toISOString().slice(0, 10) === padded ? padded : null;
}

/** Accepts 9:43, 09:43 and 09:43:00; returns 24-hour HH:MM. */
function parseTime(raw: string): string | null {
  if (!raw) return "";
  const m = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(raw.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

function parseWeeks(raw: string): number | null {
  if (!raw) return 0;
  const n = Number(raw.replace(/[^\d.-]/g, ""));
  if (!Number.isFinite(n) || n < 0 || n > 520) return null;
  return Math.round(n);
}

const norm = (s: string) => s.trim().toLowerCase();

// ── Sheet selection ───────────────────────────────────────────────

type SheetMatch = {
  worksheet: ExcelJS.Worksheet;
  headerRow: number;
  columns: Map<number, LeadColumnKey>;
  unknown: string[];
  score: number;
};

/**
 * Picks the sheet to read. The sample export from W+ ships four sheets — an
 * explanation, the raw W+ fields, the import layout, and a list of mappings to
 * confirm — and only one of them is the data. Rather than ask which, score
 * every sheet by how many of our columns it has and take the best, requiring
 * the name column so a sheet of prose can never win.
 *
 * The header is not assumed to be row 1 either: a title line above it is
 * common in a hand-made file.
 */
function pickSheet(workbook: ExcelJS.Workbook): SheetMatch | null {
  const index = buildHeaderIndex();
  let best: SheetMatch | null = null;

  for (const worksheet of workbook.worksheets) {
    const limit = Math.min(worksheet.rowCount, 10);
    for (let r = 1; r <= limit; r++) {
      const columns = new Map<number, LeadColumnKey>();
      const unknown: string[] = [];
      const seen = new Set<LeadColumnKey>();
      const row = worksheet.getRow(r);

      row.eachCell({ includeEmpty: false }, (cell, colNumber) => {
        const text = cellText(cell.value);
        if (!text) return;
        const key = index.get(normalizeHeader(text));
        // First column wins when a header repeats, so a stray copy is ignored.
        if (key && !seen.has(key)) {
          seen.add(key);
          columns.set(colNumber, key);
        } else if (!key) {
          unknown.push(text);
        }
      });

      if (!seen.has("name")) continue;
      const score = columns.size;
      if (!best || score > best.score) {
        best = { worksheet, headerRow: r, columns, unknown, score };
      }
    }
  }
  return best;
}

// ── Main entry ────────────────────────────────────────────────────

function unusable(fatal: ParseResult["fatal"]): ParseResult {
  return { sheetName: "", unknownHeaders: [], missingColumns: [], rows: [], fatal };
}

export async function parseLeadWorkbook(
  data: ArrayBuffer,
  lookups: ImportLookups,
): Promise<ParseResult> {
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(data);
  } catch {
    return unusable("unreadable");
  }

  const match = pickSheet(workbook);
  if (!match) return unusable(workbook.worksheets.length ? "noHeader" : "noSheet");

  const sourceByName = new Map(lookups.sources.map((s) => [norm(s.name), s]));
  const memberByName = new Map(lookups.members.map((m) => [norm(m.name), m]));

  const present = new Set(match.columns.values());
  const base: Omit<ParseResult, "rows" | "fatal"> = {
    sheetName: match.worksheet.name,
    unknownHeaders: [...new Set(match.unknown)],
    missingColumns: [],
  };

  const rows: ParsedRow[] = [];
  const seenKeys = new Map<string, number>(); // phone/email/LINE → first row

  const lastRow = match.worksheet.rowCount;
  if (lastRow - match.headerRow > IMPORT_ROW_LIMIT) {
    return { ...base, rows: [], fatal: "tooManyRows" };
  }

  for (let r = match.headerRow + 1; r <= lastRow; r++) {
    const row = match.worksheet.getRow(r);
    const cells = new Map<LeadColumnKey, string>();
    for (const [colNumber, key] of match.columns) {
      const text = cellText(row.getCell(colNumber).value);
      if (text) cells.set(key, text);
    }
    if (cells.size === 0) continue; // blank spacer row

    const issues: RowIssue[] = [];
    const take = (key: LeadColumnKey, max: number): string => {
      const raw = cells.get(key) ?? "";
      if (raw.length > max) {
        issues.push({ level: "warning", column: key, code: "tooLong", value: raw });
        return raw.slice(0, max);
      }
      return raw;
    };

    const name = take("name", 100);
    if (!name) {
      issues.push({ level: "error", column: "name", code: "missingName" });
    }

    // ── Source: must already exist. Importing must not invent one, or a
    //    typo in the file quietly becomes a new source in the dropdown.
    let sourceId: number | undefined;
    const sourceText = cells.get("source") ?? "";
    if (sourceText) {
      const found = sourceByName.get(norm(sourceText));
      if (found) sourceId = found.id;
      else issues.push({ level: "warning", column: "source", code: "unknownSource", value: sourceText });
    }

    // ── Assignees: likewise matched by name, never created.
    const member = (
      key: "assistant" | "sales",
      role: string,
    ): number | undefined => {
      const text = cells.get(key) ?? "";
      if (!text) return undefined;
      const found = memberByName.get(norm(text));
      if (!found) {
        issues.push({
          level: "warning",
          column: key,
          code: key === "assistant" ? "unknownAssistant" : "unknownSales",
          value: text,
        });
        return undefined;
      }
      if (found.role !== role && found.role !== "admin") {
        issues.push({
          level: "warning",
          column: key,
          code: key === "assistant" ? "notAssistant" : "notSales",
          value: text,
        });
        return undefined;
      }
      return found.id;
    };
    const assistantId = member("assistant", "assistant");
    const salesId = member("sales", "sales");

    // ── Dates and times.
    const date = (key: "entry_date" | "expected_depart" | "next_contact") => {
      const raw = cells.get(key) ?? "";
      const parsed = parseDate(raw);
      if (parsed === null) {
        issues.push({ level: "warning", column: key, code: "badDate", value: raw });
        return "";
      }
      return parsed;
    };
    const entryDate = date("entry_date");
    const expectedDepart = date("expected_depart");
    const nextContact = date("next_contact");

    const timeRaw = cells.get("entry_time") ?? "";
    const entryTime = parseTime(timeRaw);
    if (entryTime === null) {
      issues.push({ level: "warning", column: "entry_time", code: "badTime", value: timeRaw });
    }

    const weeksRaw = cells.get("expected_weeks") ?? "";
    const weeks = parseWeeks(weeksRaw);
    if (weeks === null) {
      issues.push({ level: "warning", column: "expected_weeks", code: "badWeeks", value: weeksRaw });
    }

    // ── Option columns. An unmatched value is left blank and reported, never
    //    guessed: W+'s age bands do not line up with ours, and a wrong guess
    //    is harder to find later than an empty cell.
    const option = (
      key: "age_group" | "need" | "student_type" | "season",
      map: Map<string, string>,
    ): string => {
      const raw = cells.get(key) ?? "";
      if (!raw) return "";
      const code = lookupOption(map, raw);
      if (code) return code;
      issues.push({ level: "warning", column: key, code: "unknownOption", value: raw });
      return "";
    };

    const phone = take("phone", 30);
    const email = take("email", 254);
    const lineId = take("line_id", 50);

    // ── Same person twice in one file. Reported once however many of the
    //    three contact fields match: three identical lines about one row
    //    reads as three problems when there is only one.
    let reportedDuplicate = false;
    for (const [column, value] of [
      ["phone", phone],
      ["email", email.toLowerCase()],
      ["line_id", lineId],
    ] as const) {
      if (!value) continue;
      const seenAt = `${column}:${norm(value)}`;
      const first = seenKeys.get(seenAt);
      if (first === undefined) {
        seenKeys.set(seenAt, r);
      } else if (!reportedDuplicate) {
        reportedDuplicate = true;
        issues.push({ level: "warning", column, code: "duplicateInFile", value: String(first) });
      }
    }

    rows.push({
      rowNumber: r,
      issues,
      lead: {
        name,
        phone,
        email,
        line_id: lineId,
        source_id: sourceId,
        sub_source: take("sub_source", 100),
        assistant_id: assistantId,
        sales_id: salesId,
        entry_date: entryDate,
        entry_time: entryTime ?? "",
        age_group: option("age_group", AGE_GROUP_LOOKUP),
        need: option("need", NEED_LOOKUP),
        student_type: option("student_type", STUDENT_TYPE_LOOKUP),
        expected_depart: expectedDepart || undefined,
        expected_weeks: weeks || undefined,
        next_contact: nextContact || undefined,
        season: option("season", SEASON_LOOKUP),
        lead_note: take("lead_note", 500),
        note: take("note", 1000),
      },
    });
  }

  const missing = (
    ["name", "phone", "email", "source", "sales", "entry_date"] as LeadColumnKey[]
  ).filter((k) => !present.has(k));

  if (rows.length === 0) return { ...base, rows: [], fatal: "empty" };
  return { ...base, missingColumns: missing, rows };
}
