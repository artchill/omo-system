"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { requireUser } from "@/lib/auth";
import { FEATURES } from "@/domain/features";
import { can, canSeeLead, type Role } from "@/domain/roles";
import { LEAD_STATUSES, type LeadStatus } from "@/domain/lead-status";
import { insertAuditLog } from "@/db/audit-log";
import {
  insertLead,
  updateLead,
  archiveLead,
  softDeleteLead,
  findLeadById,
  findDuplicates,
} from "@/db/leads";
import { findUserById } from "@/db/users";
import { findSubSourceById } from "@/db/sources";
import { insertContactLog } from "@/db/contact-logs";
import { insertStageEvent } from "@/db/stage-events";
import {
  findConsultInviteById,
  insertConsultInvite,
  updateConsultAttendance,
} from "@/db/consult-invites";
import { insertDeal, type NewDeal } from "@/db/deals";
import { getCommissionDefaults, isPeakSeason } from "@/db/settings";
import {
  AGE_GROUPS,
  ATTENDANCE_VALUES,
  CONTACT_CHANNELS,
  CONTACT_RESULTS,
  LEARNING_NEEDS,
  SEASONS,
  STAGE_TYPES,
  STUDENT_TYPES,
  LEAD_PAGE_SIZE_COOKIE,
  leadPageSize,
} from "@/domain/enums";
import { cleanText } from "@/lib/validate";
import {
  insertLeadNote,
  updateLeadNote,
  deleteLeadNote,
  findLeadNoteById,
} from "@/db/lead-notes";
import { todayISO } from "@/lib/format";

/** A 24-hour "HH:MM", or "" — never a half-parsed value from a stray input. */
function cleanTime(raw: FormDataEntryValue | null): string {
  const v = cleanText(raw, 5);
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : "";
}

/** Season is optional; anything not in SEASONS collapses to "" (matches the DB CHECK). */
function cleanSeason(raw: FormDataEntryValue | null): string {
  const v = cleanText(raw, 10);
  return (SEASONS as readonly string[]).includes(v) ? v : "";
}

/**
 * An option field keeps a value only if it is one of the list's codes; anything
 * else becomes "" (not chosen). The dropdowns only offer the codes, but a form
 * post can carry any text, and a stray value would sit in the database with no
 * label to show it by.
 */
function cleanOption(raw: FormDataEntryValue | null, allowed: readonly string[]): string {
  const v = cleanText(raw, 30);
  return allowed.includes(v) ? v : "";
}

const OPTION_FIELDS: Record<string, readonly string[]> = {
  age_group: AGE_GROUPS,
  need: LEARNING_NEEDS,
  student_type: STUDENT_TYPES,
};

/**
 * A sub-source only stands if it belongs to the lead's source. Picking one
 * and then changing the source, or a hand-made post, would otherwise leave a
 * lead filed as "OMO-官網 / Meta私訊". A switched-off sub-source is refused
 * too, unless it is the one the lead already has.
 */
async function resolveSubSource(
  raw: FormDataEntryValue | null,
  sourceId: number | null | undefined,
  currentId: number | null = null,
): Promise<number | null> {
  const id = parseInt(String(raw ?? ""), 10) || null;
  if (!id || !sourceId) return null;
  const sub = await findSubSourceById(id);
  if (!sub || sub.source_id !== sourceId) return null;
  return sub.active === 1 || sub.id === currentId ? sub.id : null;
}

/**
 * The lead, if this person may work on it. A lead that doesn't exist and one
 * that isn't theirs read the same, so an assistant can't use an id to learn
 * which leads exist. Every action below that takes a lead id goes through it.
 */
async function leadFor(user: { id: number; role: Role }, id: number) {
  const lead = id ? await findLeadById(id) : undefined;
  return lead && canSeeLead(user, lead) ? lead : undefined;
}

// ── Create Lead ───────────────────────────────────────────────────
export async function createLeadAction(fd: FormData) {
  const user = await requireUser();
  if (!can(user.role, "leads.create")) return { error: "permissionDenied" as const };

  const name = cleanText(fd.get("name"), 100);
  if (!name) return { error: "name" as const };

  const phone = cleanText(fd.get("phone"), 30);
  const email = cleanText(fd.get("email"), 254);
  const lineId = cleanText(fd.get("line_id"), 50);

  // Duplicate check
  const dupes = await findDuplicates(email, phone, lineId);
  // We still allow creation, but we return the warning
  const duplicateWarning = dupes.length > 0;

  const sourceId = parseInt(String(fd.get("source_id") ?? ""), 10) || undefined;
  const assistantId = parseInt(String(fd.get("assistant_id") ?? ""), 10) || undefined;
  const salesId = parseInt(String(fd.get("sales_id") ?? ""), 10) || undefined;

  const id = await insertLead({
    entry_date: cleanText(fd.get("entry_date"), 10) || todayISO(),
    source_id: sourceId,
    sub_source_id: await resolveSubSource(fd.get("sub_source_id"), sourceId) ?? undefined,
    assistant_id: assistantId,
    sales_id: salesId,
    name,
    phone,
    email,
    line_id: lineId,
    age_group: cleanOption(fd.get("age_group"), AGE_GROUPS),
    need: cleanOption(fd.get("need"), LEARNING_NEEDS),
    student_type: cleanOption(fd.get("student_type"), STUDENT_TYPES),
    note: cleanText(fd.get("note"), 1000),
    expected_depart: cleanText(fd.get("expected_depart"), 10) || undefined,
    expected_weeks: parseInt(String(fd.get("expected_weeks") ?? ""), 10) || undefined,
    next_contact: cleanText(fd.get("next_contact"), 10) || undefined,
    lead_note: cleanText(fd.get("lead_note"), 500),
    season: cleanSeason(fd.get("season")),
    entry_time: cleanTime(fd.get("entry_time")),
  });

  await insertAuditLog({
    user_id: user.id,
    lead_id: id,
    entity: "lead",
    action: "create",
    changes: { name, phone, email },
  });

  revalidatePath("/leads");
  return { id, duplicateWarning };
}

// ── Update Lead ───────────────────────────────────────────────────
export async function updateLeadAction(fd: FormData) {
  const user = await requireUser();
  if (!can(user.role, "leads.edit")) return { error: "permissionDenied" as const };

  const id = parseInt(String(fd.get("id") ?? "0"), 10);
  const existing = await leadFor(user, id);
  if (!existing) return { error: "leadNotFound" as const };

  const fields: Record<string, unknown> = {};
  const changes: Record<string, [unknown, unknown]> = {};

  const TEXT_LIMITS: Record<string, number> = { note: 1000, lead_note: 500 };

  for (const key of [
    "name", "phone", "email", "line_id", "age_group", "need",
    "student_type", "note", "lead_note", "expected_depart",
    "expected_weeks", "next_contact", "entry_date",
  ]) {
    const val = fd.get(key);
    if (val !== null) {
      const cleaned = key === "expected_weeks"
        ? (parseInt(String(val), 10) || null)
        : key in OPTION_FIELDS
          ? cleanOption(val, OPTION_FIELDS[key])
          : cleanText(val, TEXT_LIMITS[key] ?? 254);
      const oldVal = (existing as Record<string, unknown>)[key];
      if (String(cleaned ?? "") !== String(oldVal ?? "")) {
        fields[key] = cleaned;
        changes[key] = [oldVal, cleaned];
      }
    }
  }

  if (fd.get("entry_time") !== null) {
    const entryTime = cleanTime(fd.get("entry_time"));
    if (entryTime !== existing.entry_time) {
      fields.entry_time = entryTime;
      changes.entry_time = [existing.entry_time, entryTime];
    }
  }

  // Season: validated against SEASONS, "" clears it
  if (fd.get("season") !== null) {
    const season = cleanSeason(fd.get("season"));
    if (season !== existing.season) {
      fields.season = season;
      changes.season = [existing.season, season];
    }
  }

  // Source / assistant / sales. Who a lead is assigned to is only changed by
  // someone allowed to assign: for anyone else those fields are ignored, not
  // cleared — a form without them must not unassign the lead.
  const assignable = can(user.role, "leads.assign")
    ? ["source_id", "assistant_id", "sales_id"]
    : ["source_id"];
  for (const key of assignable) {
    const val = parseInt(String(fd.get(key) ?? ""), 10) || null;
    const oldVal = (existing as Record<string, unknown>)[key];
    if (val !== oldVal) {
      fields[key] = val;
      changes[key] = [oldVal, val];
    }
  }

  // Sub-source, checked against the source the lead ends up with.
  const finalSource = "source_id" in fields ? (fields.source_id as number | null) : existing.source_id;
  // A form without the field keeps the current one, as long as it still
  // belongs to the source.
  const postedSub = fd.has("sub_source_id")
    ? fd.get("sub_source_id")
    : String(existing.sub_source_id ?? "");
  const subId = await resolveSubSource(postedSub, finalSource, existing.sub_source_id);
  if (subId !== existing.sub_source_id) {
    fields.sub_source_id = subId;
    changes.sub_source_id = [existing.sub_source_id, subId];
  }

  if (Object.keys(fields).length > 0) {
    await updateLead(id, fields);
    await insertAuditLog({
      user_id: user.id,
      lead_id: id,
      entity: "lead",
      action: "update",
      changes,
    });
  }

  revalidatePath(`/leads/${id}`);
  revalidatePath("/leads");
  return {};
}

// ── Quick-assign assistant ────────────────────────────────────────
/**
 * Sets one column and nothing else. Deliberately not routed through
 * updateLeadAction: that reads every assignment field off the form and treats
 * an absent one as "clear it", so posting only an assistant would wipe the
 * lead's source and sales person along the way.
 *
 * The person is checked here as well as in the dropdown, because the dropdown
 * is only what the page offered — the request itself can say anything.
 */
export async function assignAssistantAction(
  leadId: number,
  assistantId: number | null,
): Promise<{ error?: "permissionDenied" | "leadNotFound" | "generic" }> {
  const user = await requireUser();
  if (!can(user.role, "leads.assign")) return { error: "permissionDenied" };

  const lead = await leadFor(user, leadId);
  if (!lead) return { error: "leadNotFound" };

  if (assistantId !== null) {
    const person = await findUserById(assistantId);
    const eligible =
      person && person.active === 1 && (person.role === "assistant" || person.role === "admin");
    if (!eligible) return { error: "generic" };
  }

  if (lead.assistant_id === assistantId) return {};

  await updateLead(leadId, { assistant_id: assistantId });
  await insertAuditLog({
    user_id: user.id,
    lead_id: leadId,
    entity: "lead",
    action: "update",
    changes: { assistant_id: [lead.assistant_id, assistantId] },
  });

  revalidatePath("/leads");
  revalidatePath(`/leads/${leadId}`);
  return {};
}

// ── Change Status ─────────────────────────────────────────────────
export async function changeStatusAction(fd: FormData) {
  const user = await requireUser();
  if (!can(user.role, "leads.edit")) return { error: "permissionDenied" as const };

  const id = parseInt(String(fd.get("id") ?? "0"), 10);
  const status = cleanText(fd.get("status"), 30) as LeadStatus;
  if (!LEAD_STATUSES.includes(status)) return { error: "generic" as const };

  const existing = await leadFor(user, id);
  if (!existing) return { error: "leadNotFound" as const };

  const oldStatus = existing.status;
  await updateLead(id, { status });

  // If status changed to won, also reset cycle_start
  if (status === "won" && oldStatus !== "won") {
    await updateLead(id, { cycle_start: todayISO() });
  }

  await insertAuditLog({
    user_id: user.id,
    lead_id: id,
    entity: "lead",
    action: "status_change",
    changes: { status: [oldStatus, status] },
  });

  revalidatePath(`/leads/${id}`);
  revalidatePath("/leads");
  return {};
}

// ── Archive Lead ──────────────────────────────────────────────────
export async function archiveLeadAction(fd: FormData) {
  const user = await requireUser();
  if (!can(user.role, "leads.edit")) return { error: "permissionDenied" as const };

  const id = parseInt(String(fd.get("id") ?? "0"), 10);
  if (!await leadFor(user, id)) return { error: "leadNotFound" as const };
  await archiveLead(id);
  await insertAuditLog({
    user_id: user.id,
    lead_id: id,
    entity: "lead",
    action: "archive",
    changes: {},
  });

  revalidatePath("/leads");
  return {};
}

// ── Soft Delete Lead (admin only) ─────────────────────────────────
export async function softDeleteLeadAction(fd: FormData) {
  const user = await requireUser();
  if (!can(user.role, "leads.delete")) return { error: "permissionDenied" as const };

  const id = parseInt(String(fd.get("id") ?? "0"), 10);
  const existing = await leadFor(user, id);
  if (!existing) return { error: "leadNotFound" as const };

  await softDeleteLead(id);
  await insertAuditLog({
    user_id: user.id,
    lead_id: id,
    entity: "lead",
    action: "soft_delete",
    changes: { name: existing.name },
  });

  revalidatePath("/leads");
  return {};
}

// ── Add Contact Log ───────────────────────────────────────────────
export async function addContactLogAction(fd: FormData) {
  const user = await requireUser();
  const leadId = parseInt(String(fd.get("lead_id") ?? "0"), 10);
  if (!await leadFor(user, leadId)) return { error: "leadNotFound" as const };
  const channel = cleanText(fd.get("channel"), 20);
  const result = cleanText(fd.get("result"), 20);
  const note = cleanText(fd.get("note"), 1000);
  const loggedTime = cleanText(fd.get("logged_time"), 30);

  if (!CONTACT_CHANNELS.includes(channel as typeof CONTACT_CHANNELS[number]))
    return { error: "generic" as const };
  // Result is optional — validate only when provided
  if (result && !CONTACT_RESULTS.includes(result as typeof CONTACT_RESULTS[number]))
    return { error: "generic" as const };

  await insertContactLog({
    lead_id: leadId,
    user_id: user.id,
    channel,
    result: result || "",
    note,
    logged_at: loggedTime || undefined,
  });
  await insertAuditLog({
    user_id: user.id,
    lead_id: leadId,
    entity: "contact_log",
    action: "create",
    changes: { channel, result },
  });

  revalidatePath(`/leads/${leadId}`);
  return {};
}

// ── Add Stage Event ───────────────────────────────────────────────
export async function addStageEventAction(fd: FormData) {
  const user = await requireUser();
  const leadId = parseInt(String(fd.get("lead_id") ?? "0"), 10);
  if (!await leadFor(user, leadId)) return { error: "leadNotFound" as const };
  const stage = cleanText(fd.get("stage"), 20);
  const eventDate = cleanText(fd.get("event_date"), 10) || todayISO();
  const note = cleanText(fd.get("note"), 1000);

  if (!STAGE_TYPES.includes(stage as typeof STAGE_TYPES[number]))
    return { error: "generic" as const };

  await insertStageEvent({ lead_id: leadId, user_id: user.id, stage: stage as typeof STAGE_TYPES[number], event_date: eventDate, note });
  await insertAuditLog({
    user_id: user.id,
    lead_id: leadId,
    entity: "stage_event",
    action: "create",
    changes: { stage, eventDate },
  });

  revalidatePath(`/leads/${leadId}`);
  return {};
}

// ── Add Consult Invite ────────────────────────────────────────────
export async function addConsultInviteAction(fd: FormData) {
  const user = await requireUser();
  const leadId = parseInt(String(fd.get("lead_id") ?? "0"), 10);
  if (!await leadFor(user, leadId)) return { error: "leadNotFound" as const };
  const scheduledAt = cleanText(fd.get("scheduled_at"), 20) || undefined;

  await insertConsultInvite({ lead_id: leadId, invited_by: user.id, scheduled_at: scheduledAt });
  await insertAuditLog({
    user_id: user.id,
    lead_id: leadId,
    entity: "consult_invite",
    action: "create",
    changes: { scheduledAt },
  });

  revalidatePath(`/leads/${leadId}`);
  return {};
}

// ── Update Consult Attendance ─────────────────────────────────────
export async function updateAttendanceAction(fd: FormData) {
  const user = await requireUser();
  const id = parseInt(String(fd.get("id") ?? "0"), 10);
  // The invite says which lead it belongs to; a posted lead_id could name a
  // lead of one's own while the invite id points at someone else's.
  const invite = await findConsultInviteById(id);
  if (!invite || !await leadFor(user, invite.lead_id)) return { error: "leadNotFound" as const };
  const leadId = invite.lead_id;
  const attendance = cleanText(fd.get("attendance"), 20);
  const absentReason = cleanText(fd.get("absent_reason"), 100);

  if (!ATTENDANCE_VALUES.includes(attendance as typeof ATTENDANCE_VALUES[number]))
    return { error: "generic" as const };

  await updateConsultAttendance(id, attendance as typeof ATTENDANCE_VALUES[number], absentReason);
  await insertAuditLog({
    user_id: user.id,
    lead_id: leadId,
    entity: "consult_invite",
    action: "update_attendance",
    changes: { attendance, absentReason },
  });

  revalidatePath(`/leads/${leadId}`);
  return {};
}

// ── Register Deal ─────────────────────────────────────────────────
export async function registerDealAction(fd: FormData) {
  const user = await requireUser();
  // Turned off for now (FEATURES.registerDeal); refused here too, not only
  // hidden on the page.
  if (!FEATURES.registerDeal) return { error: "permissionDenied" as const };
  if (!can(user.role, "deals.create")) return { error: "permissionDenied" as const };

  const leadId = parseInt(String(fd.get("lead_id") ?? "0"), 10);
  const existing = await leadFor(user, leadId);
  if (!existing) return { error: "leadNotFound" as const };

  const defaults = await getCommissionDefaults();
  const quoteUsd = parseFloat(String(fd.get("quote_usd") ?? "")) || undefined;
  const fxRate = parseFloat(String(fd.get("fx_rate") ?? "")) || undefined;

  // Reg fee and commission rate: admin/sales can override, assistant uses defaults
  let regFeeUsd = defaults.regFee;
  let commissionRate = defaults.rateNormal;

  if (can(user.role, "deals.edit_financials")) {
    regFeeUsd = parseFloat(String(fd.get("reg_fee_usd") ?? "")) || defaults.regFee;
    commissionRate = parseFloat(String(fd.get("commission_rate") ?? "")) || defaults.rateNormal;
  } else {
    // Assistant: use program_type to pick rate
    const programType = cleanText(fd.get("program_type"), 20);
    if (programType === "camp") {
      commissionRate = defaults.rateCamp;
      regFeeUsd = 0; // CAMP: no reg fee
    }
  }

  // Calculate net
  let netUsd: number | undefined;
  let netTwd: number | undefined;
  let amountTwd: number | undefined;
  if (quoteUsd !== undefined) {
    netUsd = (quoteUsd - regFeeUsd) * commissionRate;
    if (fxRate) {
      amountTwd = quoteUsd * fxRate;
      netTwd = netUsd * fxRate;
    }
  }
  // Allow manual override of amount_twd
  const manualAmountTwd = parseFloat(String(fd.get("amount_twd") ?? ""));
  if (!isNaN(manualAmountTwd)) amountTwd = manualAmountTwd;

  const deal: NewDeal = {
    lead_id: leadId,
    deal_date: cleanText(fd.get("deal_date"), 10) || todayISO(),
    lodging: cleanText(fd.get("lodging"), 20),
    program_type: cleanText(fd.get("program_type"), 20),
    plan: cleanText(fd.get("plan"), 30),
    campus: cleanText(fd.get("campus"), 30),
    depart_date: cleanText(fd.get("depart_date"), 10) || undefined,
    return_date: cleanText(fd.get("return_date"), 10) || undefined,
    weeks: parseInt(String(fd.get("weeks") ?? ""), 10) || undefined,
    quote_usd: quoteUsd,
    fx_rate: fxRate,
    amount_twd: amountTwd,
    reg_fee_usd: regFeeUsd,
    commission_rate: commissionRate,
    net_usd: netUsd,
    net_twd: netTwd,
    paid_currency: cleanText(fd.get("paid_currency"), 5) || "TWD",
    paid_amount: parseFloat(String(fd.get("paid_amount") ?? "")) || undefined,
    key_points: cleanText(fd.get("key_points"), 500),
    note: cleanText(fd.get("note"), 1000),
  };

  const dealId = await insertDeal(deal);

  // Set lead status to won
  await updateLead(leadId, { status: "won" });

  // Season warning check
  let seasonWarning = "";
  const departDate = deal.depart_date;
  if (departDate) {
    const peak = await isPeakSeason(departDate);
    if (deal.program_type === "camp" && !peak) {
      seasonWarning = "off_peak_camp";
    }
  }

  await insertAuditLog({
    user_id: user.id,
    lead_id: leadId,
    entity: "deal",
    action: "create",
    changes: { dealId, quoteUsd, netUsd, commissionRate },
  });

  revalidatePath(`/leads/${leadId}`);
  revalidatePath("/leads");
  return { dealId, seasonWarning };
}

// ── 諮詢筆記 ───────────────────────────────────────────────────────
export async function addLeadNoteAction(fd: FormData) {
  const user = await requireUser();
  if (!can(user.role, "leads.edit")) return { error: "permissionDenied" as const };

  const leadId = parseInt(String(fd.get("lead_id") ?? "0"), 10);
  if (!await leadFor(user, leadId)) return { error: "leadNotFound" as const };
  const body = cleanText(fd.get("body"), 4000);
  if (!leadId || !body) return { error: "generic" as const };

  const id = await insertLeadNote(leadId, user.id, body);
  await insertAuditLog({
    user_id: user.id,
    lead_id: leadId,
    entity: "lead_note",
    action: "create",
    changes: { noteId: id },
  });

  revalidatePath(`/leads/${leadId}`);
  return {};
}

export async function updateLeadNoteAction(fd: FormData) {
  const user = await requireUser();
  const id = parseInt(String(fd.get("id") ?? "0"), 10);
  const body = cleanText(fd.get("body"), 4000);
  const existing = await findLeadNoteById(id);
  if (!existing || !body) return { error: "generic" as const };
  if (!await leadFor(user, existing.lead_id)) return { error: "permissionDenied" as const };

  // A note is the author's own words — only they or an admin may rewrite it.
  if (existing.user_id !== user.id && user.role !== "admin") {
    return { error: "permissionDenied" as const };
  }

  await updateLeadNote(id, body);
  await insertAuditLog({
    user_id: user.id,
    lead_id: existing.lead_id,
    entity: "lead_note",
    action: "update",
    changes: { noteId: id },
  });

  revalidatePath(`/leads/${existing.lead_id}`);
  return {};
}

export async function deleteLeadNoteAction(fd: FormData) {
  const user = await requireUser();
  const id = parseInt(String(fd.get("id") ?? "0"), 10);
  const existing = await findLeadNoteById(id);
  if (!existing) return { error: "generic" as const };
  if (!await leadFor(user, existing.lead_id)) return { error: "permissionDenied" as const };

  if (existing.user_id !== user.id && user.role !== "admin") {
    return { error: "permissionDenied" as const };
  }

  await deleteLeadNote(id);
  await insertAuditLog({
    user_id: user.id,
    lead_id: existing.lead_id,
    entity: "lead_note",
    action: "delete",
    changes: { noteId: id },
  });

  revalidatePath(`/leads/${existing.lead_id}`);
  return {};
}

// ── Leads per page ────────────────────────────────────────────────
/**
 * Remembers the chosen page size, so the list opens at it next time — from
 * the sidebar, which carries no ?size=, as much as from a bookmark. Not
 * httpOnly-sensitive: it is a number from a fixed list.
 */
export async function setLeadPageSize(value: number): Promise<{ ok: boolean }> {
  await requireUser();
  const size = leadPageSize(value);
  if (!size) return { ok: false };
  (await cookies()).set(LEAD_PAGE_SIZE_COOKIE, String(size), {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  });
  return { ok: true };
}
