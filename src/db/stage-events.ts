import "server-only";
import { insertId, queryAll, queryOne } from "./index";
import type { StageType } from "@/domain/enums";

export type StageEventRow = {
  id: number;
  lead_id: number;
  user_id: number;
  stage: StageType;
  event_date: string;
  note: string;
  user_name?: string;
};

export async function listStageEvents(leadId: number): Promise<StageEventRow[]> {
  return (await queryAll(
    `SELECT se.*, u.name AS user_name
       FROM stage_events se
       LEFT JOIN users u ON u.id = se.user_id
       WHERE se.lead_id = ?
       ORDER BY se.event_date DESC`,
    leadId,
  )) as StageEventRow[];
}

export async function insertStageEvent(e: {
  lead_id: number;
  user_id: number;
  stage: StageType;
  event_date: string;
  note: string;
}): Promise<number> {
  return insertId(
    `INSERT INTO stage_events (lead_id, user_id, stage, event_date, note)
       VALUES (?, ?, ?, ?, ?)`,
    e.lead_id,
    e.user_id,
    e.stage,
    e.event_date,
    e.note,
  );
}

export async function hasStage(leadId: number, stage: StageType): Promise<boolean> {
  return !!(await queryOne(
    "SELECT 1 FROM stage_events WHERE lead_id = ? AND stage = ?",
    leadId,
    stage,
  ));
}
