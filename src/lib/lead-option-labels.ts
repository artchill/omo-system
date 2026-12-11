/**
 * Reverse lookup from what a person typed in a spreadsheet to the code the
 * database stores.
 *
 * Both languages are loaded, not just the current one, so a file written in
 * Chinese imports during an English session and the other way round. The codes
 * themselves are accepted too, which is what makes an exported file that
 * someone edited in a plain text editor still import.
 */
import en from "../../messages/en.json";
import zhHant from "../../messages/zh-Hant.json";
import { AGE_GROUPS, LEARNING_NEEDS, SEASONS, STUDENT_TYPES } from "@/domain/enums";
import { normalizeHeader } from "./lead-columns";

type Dict = Record<string, string>;
const MESSAGES: Record<string, Dict>[] = [
  en as unknown as Record<string, Dict>,
  zhHant as unknown as Record<string, Dict>,
];

/** Spreadsheets carry en dashes, full-width brackets and stray spaces. */
const key = (value: string) => normalizeHeader(value).replace(/[–—]/g, "-");

function buildLookup(namespace: string, codes: readonly string[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const code of codes) {
    map.set(key(code), code);
    for (const messages of MESSAGES) {
      const label = messages[namespace]?.[code];
      if (label) map.set(key(label), code);
    }
  }
  return map;
}

export const AGE_GROUP_LOOKUP = buildLookup("AgeGroup", AGE_GROUPS);
export const NEED_LOOKUP = buildLookup("LearningNeed", LEARNING_NEEDS);
export const STUDENT_TYPE_LOOKUP = buildLookup("StudentType", STUDENT_TYPES);

/** Season labels sit inside the Leads namespace rather than one of their own. */
export const SEASON_LOOKUP = (() => {
  const map = new Map<string, string>();
  for (const code of SEASONS) {
    map.set(key(code), code);
    for (const messages of MESSAGES) {
      const label = (messages.Leads as unknown as Record<string, Dict>)?.season?.[code];
      if (typeof label === "string") map.set(key(label), code);
    }
  }
  return map;
})();

/** Returns the stored code, or undefined when nothing matches. */
export function lookupOption(
  map: Map<string, string>,
  raw: string,
): string | undefined {
  return map.get(key(raw));
}
