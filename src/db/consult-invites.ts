import "server-only";
import { execute, insertId, queryAll, queryOne } from "./index";
import type { Attendance } from "@/domain/enums";

export type ConsultInviteRow = {
  id: number;
  lead_id: number;
  invited_by: number;
  invited_at: string;
  scheduled_at: string | null;
  attendance: Attendance;
  absent_reason: string;
  inviter_name?: string;
};

export async function listConsultInvites(leadId: number): Promise<ConsultInviteRow[]> {
  return (await queryAll(
    `SELECT ci.*, u.name AS inviter_name
       FROM consult_invites ci
       LEFT JOIN users u ON u.id = ci.invited_by
       WHERE ci.lead_id = ?
       ORDER BY ci.invited_at DESC`,
    leadId,
  )) as ConsultInviteRow[];
}

export async function insertConsultInvite(inv: {
  lead_id: number;
  invited_by: number;
  scheduled_at?: string;
}): Promise<number> {
  return insertId(
    `INSERT INTO consult_invites (lead_id, invited_by, invited_at, scheduled_at)
       VALUES (?, ?, ?, ?)`,
    inv.lead_id,
    inv.invited_by,
    new Date().toISOString(),
    inv.scheduled_at ?? null,
  );
}

export async function updateConsultAttendance(
  id: number,
  attendance: Attendance,
  absentReason: string,
) {
  await execute(
    "UPDATE consult_invites SET attendance = ?, absent_reason = ? WHERE id = ?",
    attendance,
    absentReason,
    id,
  );
}

export async function findConsultInviteById(
  id: number,
): Promise<{ id: number; lead_id: number } | undefined> {
  return (await queryOne("SELECT id, lead_id FROM consult_invites WHERE id = ?", id)) as
    | { id: number; lead_id: number }
    | undefined;
}
