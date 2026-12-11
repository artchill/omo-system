import "server-only";
import { SOURCE_GRADES } from "@/domain/enums";
import { db } from "./index";

export type SourceRow = {
  id: number;
  name: string;
  grade: string;
  active: number;
};

export type SubSourceRow = {
  id: number;
  source_id: number;
  name: string;
  active: number;
};

export type SourceWithSubs = SourceRow & { subs: SubSourceRow[] };

/**
 * Sources sort by grade — the order of SOURCE_GRADES, then not-set last —
 * and within a grade by when they were added. There is no hand-kept sort
 * order any more; the grade is the order.
 */
const GRADE_ORDER = `CASE grade ${SOURCE_GRADES.map((g, i) => `WHEN '${g}' THEN ${i}`).join(" ")} ELSE ${SOURCE_GRADES.length} END`;

export function listSources(includeInactive = false): SourceRow[] {
  const where = includeInactive ? "" : "WHERE active = 1";
  return db()
    .prepare(`SELECT id, name, grade, active FROM sources ${where} ORDER BY ${GRADE_ORDER}, id`)
    .all() as SourceRow[];
}

/** Sources with their sub-sources attached, in grade order. */
export function listSourcesWithSubs(includeInactive = false): SourceWithSubs[] {
  const subs = db()
    .prepare(
      `SELECT id, source_id, name, active FROM sub_sources
        ${includeInactive ? "" : "WHERE active = 1"}
        ORDER BY id`,
    )
    .all() as SubSourceRow[];
  const bySource = new Map<number, SubSourceRow[]>();
  for (const s of subs) {
    const list = bySource.get(s.source_id) ?? [];
    list.push(s);
    bySource.set(s.source_id, list);
  }
  return listSources(includeInactive).map((s) => ({ ...s, subs: bySource.get(s.id) ?? [] }));
}

export function findSourceById(id: number): SourceRow | undefined {
  return db().prepare("SELECT id, name, grade, active FROM sources WHERE id = ?").get(id) as
    | SourceRow
    | undefined;
}

export function findSubSourceById(id: number): SubSourceRow | undefined {
  return db()
    .prepare("SELECT id, source_id, name, active FROM sub_sources WHERE id = ?")
    .get(id) as SubSourceRow | undefined;
}

export function insertSource(name: string, grade: string): number {
  const r = db().prepare("INSERT INTO sources (name, grade) VALUES (?, ?)").run(name, grade);
  return Number(r.lastInsertRowid);
}

export function updateSource(id: number, name: string, grade: string, active: boolean) {
  db()
    .prepare("UPDATE sources SET name = ?, grade = ?, active = ? WHERE id = ?")
    .run(name, grade, active ? 1 : 0, id);
}

export function sourceNameExists(name: string, excludeId?: number): boolean {
  const sql = excludeId
    ? "SELECT 1 FROM sources WHERE name = ? COLLATE NOCASE AND id != ?"
    : "SELECT 1 FROM sources WHERE name = ? COLLATE NOCASE";
  const args = excludeId ? [name, excludeId] : [name];
  return !!db().prepare(sql).get(...args);
}

export function insertSubSource(sourceId: number, name: string): number {
  const r = db()
    .prepare("INSERT INTO sub_sources (source_id, name) VALUES (?, ?)")
    .run(sourceId, name);
  return Number(r.lastInsertRowid);
}

export type SubSourceChanges = {
  added: string[];
  renamed: [string, string][];
  removed: string[];
  /** Taken off the list but kept, because leads still use them. */
  hidden: string[];
};

/**
 * Makes a source's sub-sources match `wanted`, in place.
 *
 * Entries keep their id when renamed, so leads follow a rename. One taken off
 * the list is deleted when no lead uses it, and otherwise switched off: it
 * disappears from the pickers but the leads that have it keep showing it.
 * Re-adding a name that was switched off switches it back on.
 *
 * Expects to run inside a transaction; the caller provides it.
 */
export function syncSubSources(
  sourceId: number,
  wanted: { id?: number; name: string }[],
): SubSourceChanges {
  const d = db();
  const current = d
    .prepare("SELECT id, source_id, name, active FROM sub_sources WHERE source_id = ?")
    .all(sourceId) as SubSourceRow[];
  const byId = new Map(current.map((s) => [s.id, s]));
  const keptIds = new Set(wanted.filter((w) => w.id && byId.has(w.id)).map((w) => w.id!));
  const changes: SubSourceChanges = { added: [], renamed: [], removed: [], hidden: [] };

  // 1. Remove what is no longer listed first, so its name is free for reuse.
  for (const s of current) {
    if (keptIds.has(s.id) || s.active === 0) continue;
    const used = d.prepare("SELECT 1 FROM leads WHERE sub_source_id = ? LIMIT 1").get(s.id);
    if (used) {
      d.prepare("UPDATE sub_sources SET active = 0 WHERE id = ?").run(s.id);
      changes.hidden.push(s.name);
    } else {
      d.prepare("DELETE FROM sub_sources WHERE id = ?").run(s.id);
      changes.removed.push(s.name);
    }
  }

  // 2. Renames and additions.
  for (const w of wanted) {
    const existing = w.id ? byId.get(w.id) : undefined;
    if (existing) {
      if (existing.name !== w.name || existing.active === 0) {
        d.prepare("UPDATE sub_sources SET name = ?, active = 1 WHERE id = ?").run(w.name, existing.id);
        if (existing.name !== w.name) changes.renamed.push([existing.name, w.name]);
      }
      continue;
    }
    const hiddenTwin = d
      .prepare("SELECT id FROM sub_sources WHERE source_id = ? AND name = ? COLLATE NOCASE")
      .get(sourceId, w.name) as { id: number } | undefined;
    if (hiddenTwin) {
      d.prepare("UPDATE sub_sources SET active = 1 WHERE id = ?").run(hiddenTwin.id);
    } else {
      insertSubSource(sourceId, w.name);
    }
    changes.added.push(w.name);
  }
  return changes;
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

/** How many leads use each sub-source, soft-deleted ones included. */
export function subSourceUsageCounts(): Map<number, number> {
  const rows = db()
    .prepare(
      `SELECT sub_source_id AS id, COUNT(*) AS n FROM leads
        WHERE sub_source_id IS NOT NULL GROUP BY sub_source_id`,
    )
    .all() as { id: number; n: number }[];
  return new Map(rows.map((r) => [r.id, r.n]));
}
