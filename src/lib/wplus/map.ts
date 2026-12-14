import type { LeadStage } from "../../domain/lead-stage.ts";

/**
 * Turning a W+ inquiry into an OMO lead. Pure functions, no database or
 * network, so the rules can be tested on their own.
 *
 * W+ sends the source, sub-source and owner as ID numbers; the sync looks
 * them up and passes the names in. Age, purpose and gender are W+ codes with
 * no agreed OMO equivalent yet, so they are not carried over.
 */

export const WPLUS_APPS = ["plus", "kids"] as const;
export type WplusApp = (typeof WPLUS_APPS)[number];

export type WplusInquiry = {
  id: number;
  name: string | null;
  child_name?: string | null;
  phone: string | null;
  email: string | null;
  line_id: string | null;
  source: string | number | null;
  source_detail: string | number | null;
  owner_id: number | null;
  remark: string | null;
  created_at: string;
  /** W+'s stage: 1 一般, 2 有效, 3 預約, 4 試課. */
  status?: number | string | null;
  won_at?: string | null;
  closed?: boolean;
  formatted_id?: string;
};

/** What the sync needs to know about one inquiry before writing it. */
export type MappedLead = {
  wplus_app: WplusApp;
  wplus_id: number;
  wplus_ref: string;
  name: string;
  phone: string;
  email: string;
  line_id: string;
  source_name?: string;
  sub_source_name?: string;
  owner_email?: string;
  entry_date: string;
  entry_time: string;
  note: string;
  lead_note: string;
  stage: LeadStage;
};

const clip = (value: unknown, max: number) => String(value ?? "").trim().slice(0, max);

/**
 * W+ stores Taiwan numbers as +886 9xx…; the team types and searches them as
 * 09xx…. Other countries keep their + form.
 */
export function normalizePhone(raw: string | null | undefined): string {
  const s = String(raw ?? "").trim();
  if (!s) return "";
  const digits = s.replace(/[^\d+]/g, "");
  if (digits.startsWith("+886")) return "0" + digits.slice(4).replace(/^0/, "");
  if (digits.startsWith("886") && digits.length >= 11) return "0" + digits.slice(3).replace(/^0/, "");
  return digits;
}

/** A key for matching the same phone written two ways. */
export function phoneKey(raw: string | null | undefined): string {
  return normalizePhone(raw).replace(/\D/g, "");
}

/** W+ timestamps are UTC; OMO entry dates are Taipei days. */
export function taipeiDateTime(iso: string): { date: string; time: string } {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { date: "", time: "" };
  const p: Record<string, string> = {};
  for (const part of new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(d)) {
    p[part.type] = part.value;
  }
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}

/**
 * W+'s 名單階段 as an OMO stage. Won and closed are their own flags in W+
 * (won_at, closed); a lead W+ has won counts as won even once closed.
 */
export function wplusStage(q: Pick<WplusInquiry, "status" | "won_at" | "closed">): LeadStage {
  if (q.won_at) return "won";
  if (q.closed === true) return "closed";
  switch (Number(q.status)) {
    case 2:
      return "active";
    case 3:
      return "booked";
    case 4:
      return "trial";
    case 5:
      return "won";
    default:
      return "lead";
  }
}

export type Lookups = {
  sources: Map<string, string>; // W+ source id → name
  details: Map<string, string>; // W+ sub-source id → name
  users: Map<number, string>; // W+ user id → email
};

export function mapInquiry(app: WplusApp, q: WplusInquiry, lookups: Lookups): MappedLead {
  const { date, time } = taipeiDateTime(q.created_at);
  const child = clip(q.child_name, 50);
  const sourceKey = q.source == null ? "" : String(q.source);
  const detailKey = q.source_detail == null ? "" : String(q.source_detail);
  const ref = clip(q.formatted_id || `${app === "kids" ? "WKL" : "WPL"}-${q.id}`, 30);
  return {
    wplus_app: app,
    wplus_id: q.id,
    wplus_ref: ref,
    // A lead always has a name in OMO; fall back to the child, then the W+ number.
    name: clip(q.name, 100) || child || ref,
    phone: clip(normalizePhone(q.phone), 30),
    email: clip(q.email, 254),
    line_id: clip(q.line_id, 50),
    source_name: lookups.sources.get(sourceKey) || undefined,
    sub_source_name: lookups.details.get(detailKey) || undefined,
    owner_email: q.owner_id != null ? lookups.users.get(q.owner_id)?.toLowerCase() : undefined,
    entry_date: date,
    entry_time: time,
    note: clip(q.remark, 2000),
    lead_note: child ? `孩童：${child}` : "",
    stage: wplusStage(q),
  };
}
