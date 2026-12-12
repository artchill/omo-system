import "server-only";
import { insertId, queryAll, queryOne } from "./index";

export type ContactLogRow = {
  id: number;
  lead_id: number;
  user_id: number;
  channel: string;
  result: string;
  note: string;
  logged_at: string;
  user_name?: string;
};

export async function listContactLogs(leadId: number): Promise<ContactLogRow[]> {
  return (await queryAll(
    `SELECT cl.*, u.name AS user_name
       FROM contact_logs cl
       LEFT JOIN users u ON u.id = cl.user_id
       WHERE cl.lead_id = ?
       ORDER BY cl.logged_at DESC`,
    leadId,
  )) as ContactLogRow[];
}

export async function insertContactLog(log: {
  lead_id: number;
  user_id: number;
  channel: string;
  result: string;
  note: string;
  logged_at?: string;
}): Promise<number> {
  return insertId(
    `INSERT INTO contact_logs (lead_id, user_id, channel, result, note, logged_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    log.lead_id,
    log.user_id,
    log.channel,
    log.result,
    log.note,
    log.logged_at || new Date().toISOString(),
  );
}

export async function countContactLogs(leadId: number): Promise<number> {
  const row = (await queryOne(
    "SELECT COUNT(*)::integer AS n FROM contact_logs WHERE lead_id = ?",
    leadId,
  )) as { n: number } | undefined;
  return Number(row?.n ?? 0);
}
