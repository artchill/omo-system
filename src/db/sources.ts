import "server-only";
import { db } from "./index";

export type SourceRow = {
  id: number;
  name: string;
  grade: string;
  active: number;
  sort: number;
};

export function listSources(includeInactive = false): SourceRow[] {
  const sql = includeInactive
    ? "SELECT * FROM sources ORDER BY sort, name COLLATE NOCASE"
    : "SELECT * FROM sources WHERE active = 1 ORDER BY sort, name COLLATE NOCASE";
  return db().prepare(sql).all() as unknown as SourceRow[];
}

export function findSourceById(id: number): SourceRow | undefined {
  return db().prepare("SELECT * FROM sources WHERE id = ?").get(id) as
    | SourceRow
    | undefined;
}

export function insertSource(name: string, grade: string, sort: number): number {
  const r = db()
    .prepare("INSERT INTO sources (name, grade, sort) VALUES (?, ?, ?)")
    .run(name, grade, sort);
  return Number(r.lastInsertRowid);
}

export function updateSource(
  id: number,
  name: string,
  grade: string,
  active: boolean,
  sort: number,
) {
  db()
    .prepare(
      "UPDATE sources SET name = ?, grade = ?, active = ?, sort = ? WHERE id = ?",
    )
    .run(name, grade, active ? 1 : 0, sort, id);
}

export function sourceNameExists(name: string, excludeId?: number): boolean {
  const sql = excludeId
    ? "SELECT 1 FROM sources WHERE name = ? COLLATE NOCASE AND id != ?"
    : "SELECT 1 FROM sources WHERE name = ? COLLATE NOCASE";
  const args = excludeId ? [name, excludeId] : [name];
  return !!db().prepare(sql).get(...args);
}

/**
 * How many rows point at each source, soft-deleted leads included: the
 * database refuses to delete a source anything still references, and a
 * lead in the bin still references its source.
 */
export function sourceUsageCounts(): Map<number, number> {
  const rows = db()
    .prepare(
      `SELECT source_id AS id, COUNT(*) AS n FROM (
         SELECT source_id FROM leads            WHERE source_id IS NOT NULL
         UNION ALL
         SELECT source_id FROM lead_submissions WHERE source_id IS NOT NULL
       ) GROUP BY source_id`,
    )
    .all() as { id: number; n: number }[];
  return new Map(rows.map((r) => [r.id, r.n]));
}

export function deleteSource(id: number) {
  db().prepare("DELETE FROM sources WHERE id = ?").run(id);
}
