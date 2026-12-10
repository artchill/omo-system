/**
 * The one definition of the lead spreadsheet layout.
 *
 * Export writes these columns in this order and import reads them back, so a
 * file that leaves the system can be edited and brought straight back in. Both
 * sides share this list on purpose: a column added here appears in the export
 * and becomes importable in the same change, and the two can never drift.
 *
 * Import matches a column by any of its headers, in either language, so a file
 * exported in English imports into a Chinese session and the other way round.
 * A header the list does not know is ignored rather than rejected — the sample
 * export from W+ carries bookkeeping columns we have no field for.
 */

export const LEAD_COLUMN_KEYS = [
  "name",
  "phone",
  "email",
  "line_id",
  "source",
  "sub_source",
  "assistant",
  "sales",
  "entry_date",
  "entry_time",
  "age_group",
  "need",
  "student_type",
  "expected_depart",
  "expected_weeks",
  "next_contact",
  "season",
  "lead_note",
  "note",
] as const;
export type LeadColumnKey = (typeof LEAD_COLUMN_KEYS)[number];

export type LeadColumn = {
  key: LeadColumnKey;
  /** Written on export, in the exporting session's language. */
  header: { "zh-Hant": string; en: string };
  /** Also accepted on import. Covers older spellings and W+'s own wording. */
  aliases?: string[];
  required?: boolean;
  width: number;
};

export const LEAD_COLUMNS: LeadColumn[] = [
  { key: "name", header: { "zh-Hant": "姓名", en: "Name" }, aliases: ["名字", "名單姓名"], required: true, width: 16 },
  { key: "phone", header: { "zh-Hant": "電話", en: "Phone" }, aliases: ["手機", "聯絡電話"], width: 16 },
  { key: "email", header: { "zh-Hant": "電子郵件", en: "Email" }, aliases: ["email", "信箱", "電郵"], width: 26 },
  { key: "line_id", header: { "zh-Hant": "LINE ID", en: "LINE ID" }, aliases: ["line", "lineid"], width: 16 },
  { key: "source", header: { "zh-Hant": "來源", en: "Source" }, aliases: ["來源大類"], width: 14 },
  // W+ calls it 來源細項; the source list calls it 來源細部分類.
  { key: "sub_source", header: { "zh-Hant": "來源細部分類", en: "Sub-source" }, aliases: ["子來源", "來源細項"], width: 22 },
  { key: "assistant", header: { "zh-Hant": "業務助理", en: "Assistant" }, width: 14 },
  { key: "sales", header: { "zh-Hant": "業務", en: "Sales" }, aliases: ["負責人"], width: 14 },
  { key: "entry_date", header: { "zh-Hant": "進單日", en: "Entry date" }, width: 12 },
  { key: "entry_time", header: { "zh-Hant": "進單時間", en: "Entry time" }, width: 10 },
  { key: "age_group", header: { "zh-Hant": "年齡層", en: "Age group" }, aliases: ["年齡"], width: 12 },
  { key: "need", header: { "zh-Hant": "學習需求", en: "Learning need" }, aliases: ["學習目的"], width: 14 },
  { key: "student_type", header: { "zh-Hant": "學生類型", en: "Student type" }, width: 12 },
  { key: "expected_depart", header: { "zh-Hant": "預計出發日", en: "Expected departure" }, width: 14 },
  { key: "expected_weeks", header: { "zh-Hant": "預計週數", en: "Expected weeks" }, width: 12 },
  { key: "next_contact", header: { "zh-Hant": "下次聯繫日", en: "Next contact" }, width: 14 },
  { key: "season", header: { "zh-Hant": "淡旺季", en: "Season" }, width: 10 },
  // W+ writes 備註 with the other 注; accept both so neither file is rejected.
  { key: "lead_note", header: { "zh-Hant": "名單備注", en: "Lead note" }, aliases: ["名單備註"], width: 24 },
  { key: "note", header: { "zh-Hant": "備註", en: "Notes" }, aliases: ["備注"], width: 30 },
];

/** Export-only. Import ignores it: an imported lead always starts unworked. */
export const STATUS_HEADER = { "zh-Hant": "狀態", en: "Status" };

/**
 * Headers are compared loosely, because a hand-edited file picks up stray
 * spaces, a trailing "*" marking a required column, and full-width brackets.
 */
export function normalizeHeader(raw: unknown): string {
  return String(raw ?? "")
    .replace(/[\s*＊:：()（）_-]/g, "")
    .trim()
    .toLowerCase();
}

/** Every spelling of a column that import accepts. */
export function headersFor(column: LeadColumn): string[] {
  return [column.header["zh-Hant"], column.header.en, ...(column.aliases ?? [])];
}

/** normalised header → column key, for every accepted spelling. */
export function buildHeaderIndex(): Map<string, LeadColumnKey> {
  const index = new Map<string, LeadColumnKey>();
  for (const column of LEAD_COLUMNS) {
    for (const header of headersFor(column)) {
      index.set(normalizeHeader(header), column.key);
    }
  }
  return index;
}
