import "server-only";
import { execute, insertId, queryAll, queryOne } from "./index";

export type AttendanceRow = {
  id: number;
  user_id: number;
  date: string;
  check_in: string | null;
  check_out: string | null;
  note: string;
  created_at: string;
  user_name?: string;
};

const now = () => new Date().toISOString();

/** List attendance records, optionally filtered by user and/or date range. */
export async function listAttendance(opts: {
  userId?: number;
  from?: string;
  to?: string;
  limit?: number;
  offset?: number;
}): Promise<{ rows: AttendanceRow[]; total: number }> {
  const where: string[] = [];
  const params: (string | number | null)[] = [];
  if (opts.userId) {
    where.push("a.user_id = ?");
    params.push(opts.userId);
  }
  if (opts.from) {
    where.push("a.date >= ?");
    params.push(opts.from);
  }
  if (opts.to) {
    where.push("a.date <= ?");
    params.push(opts.to);
  }
  const whereClause = where.length ? `WHERE ${where.join(" AND ")}` : "";

  const total = Number(
    (
      (await queryOne(
        `SELECT COUNT(*)::integer AS n FROM attendance a ${whereClause}`,
        ...params,
      )) as { n: number }
    ).n,
  );

  const limit = opts.limit ?? 50;
  const offset = opts.offset ?? 0;

  const rows = (await queryAll(
    `SELECT a.*, u.name AS user_name
       FROM attendance a
       LEFT JOIN users u ON u.id = a.user_id
       ${whereClause}
       ORDER BY a.date DESC, a.check_in DESC
       LIMIT ? OFFSET ?`,
    ...params,
    limit,
    offset,
  )) as AttendanceRow[];

  return { rows, total };
}

/** Find today's attendance record for a user. */
export async function findTodayAttendance(
  userId: number,
  date: string,
): Promise<AttendanceRow | undefined> {
  return (await queryOne(
    "SELECT * FROM attendance WHERE user_id = ? AND date = ?",
    userId,
    date,
  )) as AttendanceRow | undefined;
}

/** Clock in: create a new attendance record. */
export async function clockIn(userId: number, date: string): Promise<number> {
  const t = now();
  return insertId(
    `INSERT INTO attendance (user_id, date, check_in, created_at)
       VALUES (?, ?, ?, ?)`,
    userId,
    date,
    t,
    t,
  );
}

/** Clock out: set check_out on existing record. */
export async function clockOut(id: number) {
  await execute("UPDATE attendance SET check_out = ? WHERE id = ?", now(), id);
}

/** Update attendance note. */
export async function updateAttendanceNote(id: number, note: string) {
  await execute("UPDATE attendance SET note = ? WHERE id = ?", note, id);
}
