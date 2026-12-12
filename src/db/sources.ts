import "server-only";
import { SOURCE_GRADES } from "@/domain/enums";
import { execute, insertId, queryAll, queryOne } from "./index";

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

export async function listSources(includeInactive = false): Promise<SourceRow[]> {
  const where = includeInactive ? "" : "WHERE active = 1";
  return (await queryAll(
    `SELECT id, name, grade, active FROM sources ${where} ORDER BY ${GRADE_ORDER}, id`,
  )) as SourceRow[];
}

/** Sources with their sub-sources attached, in grade order. */
export async function listSourcesWithSubs(includeInactive = false): Promise<SourceWithSubs[]> {
  const subs = (await queryAll(`SELECT id, source_id, name, active FROM sub_sources
        ${includeInactive ? "" : "WHERE active = 1"}
        ORDER BY id`)) as SubSourceRow[];
  const bySource = new Map<number, SubSourceRow[]>();
  for (const s of subs) {
    const list = bySource.get(s.source_id) ?? [];
    list.push(s);
    bySource.set(s.source_id, list);
  }
  return (await listSources(includeInactive)).map((s) => ({
    ...s,
    subs: bySource.get(s.id) ?? [],
  }));
}

export async function findSourceById(id: number): Promise<SourceRow | undefined> {
  return (await queryOne("SELECT id, name, grade, active FROM sources WHERE id = ?", id)) as
    | SourceRow
    | undefined;
}

export async function findSubSourceById(id: number): Promise<SubSourceRow | undefined> {
  return (await queryOne(
    "SELECT id, source_id, name, active FROM sub_sources WHERE id = ?",
    id,
  )) as SubSourceRow | undefined;
}

export async function insertSource(name: string, grade: string): Promise<number> {
  return insertId("INSERT INTO sources (name, grade) VALUES (?, ?)", name, grade);
}

export async function updateSource(id: number, name: string, grade: string, active: boolean) {
  await execute(
    "UPDATE sources SET name = ?, grade = ?, active = ? WHERE id = ?",
    name,
    grade,
    active ? 1 : 0,
    id,
  );
}

export async function sourceNameExists(name: string, excludeId?: number): Promise<boolean> {
  const sql = excludeId
    ? "SELECT 1 FROM sources WHERE lower(name) = lower(?) AND id != ?"
    : "SELECT 1 FROM sources WHERE lower(name) = lower(?)";
  const args = excludeId ? [name, excludeId] : [name];
  return !!(await queryOne(sql, ...args));
}

export async function insertSubSource(sourceId: number, name: string): Promise<number> {
  return insertId("INSERT INTO sub_sources (source_id, name) VALUES (?, ?)", sourceId, name);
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
export async function syncSubSources(
  sourceId: number,
  wanted: { id?: number; name: string }[],
): Promise<SubSourceChanges> {
  const current = (await queryAll(
    "SELECT id, source_id, name, active FROM sub_sources WHERE source_id = ?",
    sourceId,
  )) as SubSourceRow[];
  const byId = new Map(current.map((s) => [s.id, s]));
  const keptIds = new Set(wanted.filter((w) => w.id && byId.has(w.id)).map((w) => w.id!));
  const changes: SubSourceChanges = { added: [], renamed: [], removed: [], hidden: [] };

  // 1. Remove what is no longer listed first, so its name is free for reuse.
  for (const s of current) {
    if (keptIds.has(s.id) || s.active === 0) continue;
    const used = await queryOne("SELECT 1 FROM leads WHERE sub_source_id = ? LIMIT 1", s.id);
    if (used) {
      await execute("UPDATE sub_sources SET active = 0 WHERE id = ?", s.id);
      changes.hidden.push(s.name);
    } else {
      await execute("DELETE FROM sub_sources WHERE id = ?", s.id);
      changes.removed.push(s.name);
    }
  }

  // 2. Renames and additions.
  for (const w of wanted) {
    const existing = w.id ? byId.get(w.id) : undefined;
    if (existing) {
      if (existing.name !== w.name || existing.active === 0) {
        await execute(
          "UPDATE sub_sources SET name = ?, active = 1 WHERE id = ?",
          w.name,
          existing.id,
        );
        if (existing.name !== w.name) changes.renamed.push([existing.name, w.name]);
      }
      continue;
    }
    const hiddenTwin = (await queryOne(
      "SELECT id FROM sub_sources WHERE source_id = ? AND lower(name) = lower(?)",
      sourceId,
      w.name,
    )) as { id: number } | undefined;
    if (hiddenTwin) {
      await execute("UPDATE sub_sources SET active = 1 WHERE id = ?", hiddenTwin.id);
    } else {
      await insertSubSource(sourceId, w.name);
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
export async function sourceUsageCounts(): Promise<Map<number, number>> {
  const rows = (await queryAll(`SELECT source_id AS id, COUNT(*)::integer AS n FROM (
         SELECT source_id FROM leads            WHERE source_id IS NOT NULL
         UNION ALL
         SELECT source_id FROM lead_submissions WHERE source_id IS NOT NULL
       ) GROUP BY source_id`)) as { id: number; n: number }[];
  return new Map(rows.map((r) => [r.id, r.n]));
}

export async function deleteSource(id: number) {
  await execute("DELETE FROM sources WHERE id = ?", id);
}

/** How many leads use each sub-source, soft-deleted ones included. */
export async function subSourceUsageCounts(): Promise<Map<number, number>> {
  const rows = (await queryAll(`SELECT sub_source_id AS id, COUNT(*)::integer AS n FROM leads
        WHERE sub_source_id IS NOT NULL GROUP BY sub_source_id`)) as { id: number; n: number }[];
  return new Map(rows.map((r) => [r.id, r.n]));
}
