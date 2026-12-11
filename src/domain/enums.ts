/**
 * CRM domain enumerations — stored as these codes in the database.
 * Labels for the UI live in messages/*.json under their respective namespaces.
 */

// ── Contact channels ──────────────────────────────────────────────
export const CONTACT_CHANNELS = [
  "line",
  "phone",
  "sms",
  "email",
  "zoom",
  "google_meet",
  "in_person",
  "other",
] as const;
export type ContactChannel = (typeof CONTACT_CHANNELS)[number];

// ── Contact results ───────────────────────────────────────────────
export const CONTACT_RESULTS = [
  "connected",
  "no_answer",
  "wrong_number",
  "callback",
  "left_message",
  "inquiry",
  "other",
] as const;
export type ContactResult = (typeof CONTACT_RESULTS)[number];

// ── Age groups ────────────────────────────────────────────────────
export const AGE_GROUPS = [
  "under_10",
  "10_12",
  "13_15",
  "16_18",
  "19_22",
  "23_30",
  "over_30",
] as const;
export type AgeGroup = (typeof AGE_GROUPS)[number];

// ── Learning needs ────────────────────────────────────────────────
/**
 * 學習需求. Imported leads arrive carrying this, so the codes are stable and
 * the labels live in messages/*.json.
 */
export const LEARNING_NEEDS = [
  "career_development",
  "parent_child",
  "exam_prep",
  "hobby",
  "senior_study",
  "leisure_travel",
  "other",
] as const;
export type LearningNeed = (typeof LEARNING_NEEDS)[number];

// ── Student types ─────────────────────────────────────────────────
/**
 * How the student came to us. Two values since 2026-12: 直收 (taken on
 * directly) and 線上轉線下 (moved from the online product to in-person).
 * The six earlier codes were retired by migration 7, which clears them.
 */
export const STUDENT_TYPES = ["direct", "online"] as const;
export type StudentType = (typeof STUDENT_TYPES)[number];

// ── Stage event stages ────────────────────────────────────────────
export const STAGE_TYPES = [
  "valid",
  "consult",
  "invite_trial",
  "trial",
] as const;
export type StageType = (typeof STAGE_TYPES)[number];

// ── Campuses ──────────────────────────────────────────────────────
export const CAMPUSES = [
  "cebu",
  "baguio",
  "clark",
  "manila",
  "iloilo",
  "bacolod",
] as const;
export type Campus = (typeof CAMPUSES)[number];

// ── Plans ─────────────────────────────────────────────────────────
export const PLANS = [
  "general_esl",
  "intensive_esl",
  "ielts",
  "business",
] as const;
export type Plan = (typeof PLANS)[number];

// ── Lodging ───────────────────────────────────────────────────────
export const LODGING_TYPES = ["homestay", "dormitory"] as const;
export type LodgingType = (typeof LODGING_TYPES)[number];

// ── Program types ─────────────────────────────────────────────────
export const PROGRAM_TYPES = ["regular", "camp"] as const;
export type ProgramType = (typeof PROGRAM_TYPES)[number];

// ── Attendance ────────────────────────────────────────────────────
export const ATTENDANCE_VALUES = ["pending", "attended", "absent"] as const;
export type Attendance = (typeof ATTENDANCE_VALUES)[number];

// ── Absent reasons ────────────────────────────────────────────────
export const ABSENT_REASONS = [
  "no_response",
  "not_interested",
  "no_show",
  "other",
] as const;
export type AbsentReason = (typeof ABSENT_REASONS)[number];

// ── Source grades ─────────────────────────────────────────────────
/**
 * Source grades, best first — the order Source Management and every source
 * dropdown sort by. "-" means deliberately ungraded (無業績成交, Winning學校);
 * "" means not set yet, which is how a source an import created arrives, and
 * sorts last so it is easy to find.
 */
export const SOURCE_GRADES = ["A", "B", "C", "MGM", "續", "-"] as const;
export type SourceGrade = (typeof SOURCE_GRADES)[number];

// ── Season (淡旺季) ────────────────────────────────────────────────
// "" = unset, matches the DB CHECK constraint on leads.season
export const SEASONS = ["peak", "off"] as const;
export type Season = (typeof SEASONS)[number];

/**
 * Translate an option code, falling back to the stored value when it is not
 * in the list. Option lists change (學習需求 was replaced once already) and
 * imported rows can carry anything, so a page must not break on a code it
 * does not recognise.
 */
export function optionLabel(
  t: (key: string) => string,
  allowed: readonly string[],
  value: string | null | undefined,
  fallback = "—",
): string {
  if (!value) return fallback;
  return allowed.includes(value) ? t(value) : value;
}

/** How many leads one page of the list can show; 100 at most. */
export const LEAD_PAGE_SIZES = [10, 20, 50, 100] as const;
export const DEFAULT_LEAD_PAGE_SIZE = 20;
export const LEAD_PAGE_SIZE_COOKIE = "omo_leads_per_page";

/** A page size from the list, or undefined for anything else. */
export function leadPageSize(raw: unknown): number | undefined {
  const n = Number(raw);
  return (LEAD_PAGE_SIZES as readonly number[]).includes(n) ? n : undefined;
}
