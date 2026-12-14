import "server-only";
import { execute, queryAll, queryOne } from "./index";

export type AuditLogRow = {
  id: number;
  user_id: number | null;
  lead_id: number | null;
  entity: string;
  action: string;
  changes: string;
  at: string;
  user_name?: string;
  lead_name?: string;
};

/** Record a change to the audit log. `changes` is a JSON string of {field: [old, new]}. */
export async function insertAuditLog(entry: {
  /** null for changes the system makes on its own, such as the W+ sync. */
  user_id: number | null;
  lead_id?: number;
  entity: string;
  action: string;
  changes: Record<string, unknown>;
}) {
  await execute(
    `INSERT INTO audit_log (user_id, lead_id, entity, action, changes, at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    entry.user_id,
    entry.lead_id ?? null,
    entry.entity,
    entry.action,
    JSON.stringify(entry.changes),
    new Date().toISOString(),
  );
}

export type AuditLogFilter = {
  leadId?: number;
  entity?: string;
  limit?: number;
  offset?: number;
};

export async function listAuditLogs(filter: AuditLogFilter = {}): Promise<{
  rows: AuditLogRow[];
  total: number;
}> {
  const where: string[] = [];
  const params: (string | number | null)[] = [];

  if (filter.leadId) {
    where.push("a.lead_id = ?");
    params.push(filter.leadId);
  }
  if (filter.entity) {
    where.push("a.entity = ?");
    params.push(filter.entity);
  }

  const whereClause = where.length ? `WHERE ${where.join(" AND ")}` : "";

  const total = Number(
    (
      (await queryOne(
        `SELECT COUNT(*)::integer AS n FROM audit_log a ${whereClause}`,
        ...params,
      )) as { n: number } | undefined
    )?.n ?? 0,
  );

  const limit = filter.limit ?? 50;
  const offset = filter.offset ?? 0;

  const rows = (await queryAll(
    `SELECT a.*, u.name AS user_name, l.name AS lead_name
       FROM audit_log a
       LEFT JOIN users u ON u.id = a.user_id
       LEFT JOIN leads l ON l.id = a.lead_id
       ${whereClause}
       ORDER BY a.at DESC
       LIMIT ? OFFSET ?`,
    ...params,
    limit,
    offset,
  )) as AuditLogRow[];

  return { rows, total };
}
