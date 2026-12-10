import assert from "node:assert/strict";
import { test } from "node:test";
import { DatabaseSync } from "node:sqlite";
import { MIGRATIONS } from "../src/db/migrations.ts";

function fresh() {
  const d = new DatabaseSync(":memory:");
  d.exec("PRAGMA foreign_keys = ON");
  for (const m of MIGRATIONS) d.exec(m.sql);
  return d;
}
const t = "2026-01-01T00:00:00Z";
const add = (d: DatabaseSync, email: string, role = "admin") =>
  d
    .prepare(
      "INSERT INTO users (email,name,password_hash,role,created_at,updated_at) VALUES (?,?,?,?,?,?)",
    )
    .run(email, "n", "h", role, t, t);

test("migration ids are unique and ascending", () => {
  const ids = MIGRATIONS.map((m) => m.id);
  assert.deepEqual(ids, [...ids].sort((a, b) => a - b));
  assert.equal(new Set(ids).size, ids.length);
});

test("emails are unique case-insensitively", () => {
  const d = fresh();
  add(d, "A@x.com");
  assert.throws(() => add(d, "a@X.com"));
});

test("role and locale are constrained", () => {
  const d = fresh();
  assert.throws(() => add(d, "b@x.com", "root"));
  add(d, "c@x.com");
  assert.throws(() => d.exec("UPDATE users SET locale='fr'"));
});

test("deleting a user deletes their sessions", () => {
  const d = fresh();
  const id = Number(add(d, "d@x.com").lastInsertRowid);
  d.prepare("INSERT INTO sessions (id,user_id,expires_at,created_at) VALUES ('s',?,?,?)").run(id, t, t);
  d.prepare("DELETE FROM users WHERE id=?").run(id);
  assert.equal(d.prepare("SELECT COUNT(*) n FROM sessions").get()?.n, 0);
});

test("migration 7 clears retired student types and keeps the new ones", () => {
  const d = new DatabaseSync(":memory:");
  for (const m of MIGRATIONS.filter((m) => m.id < 7)) d.exec(m.sql);
  const lead = (name: string, type: string) =>
    d
      .prepare(
        "INSERT INTO leads (name, entry_date, student_type, created_at, updated_at) VALUES (?,?,?,?,?)",
      )
      .run(name, "2026-12-01", type, t, t);
  for (const old of ["new", "returning", "referral", "transfer", "day_student", "other"]) lead(old, old);
  lead("direct", "direct");
  lead("online", "online");
  lead("blank", "");

  d.exec(MIGRATIONS.find((m) => m.id === 7)!.sql);

  const rows = d.prepare("SELECT name, student_type FROM leads ORDER BY id").all() as {
    name: string;
    student_type: string;
  }[];
  for (const r of rows) {
    const expected = r.name === "direct" || r.name === "online" ? r.name : "";
    assert.equal(r.student_type, expected, `lead "${r.name}"`);
  }
});

test("migration 8 replaces the source list and carries leads across", () => {
  const d = new DatabaseSync(":memory:");
  d.exec("PRAGMA foreign_keys = ON");
  for (const m of MIGRATIONS.filter((m) => m.id < 8)) d.exec(m.sql);

  // As a real database stood: the import had already created OMO-Meta廣告,
  // and someone had added a source of their own that nothing uses.
  d.exec("INSERT INTO sources (name, grade, sort) VALUES ('OMO-Meta廣告', '', 11), ('自訂來源', 'B', 12)");
  const src = (name: string) =>
    (d.prepare("SELECT id FROM sources WHERE name = ?").get(name) as { id: number }).id;
  const lead = (name: string, source: string, sub = "") =>
    d
      .prepare(
        "INSERT INTO leads (name, entry_date, source_id, sub_source, created_at, updated_at) VALUES (?,?,?,?,?,?)",
      )
      .run(name, "2026-12-01", src(source), sub, t, t);
  lead("converted-import", "FB廣告", "OMO-Meta廣告 / 名單表單-Autoturn");
  lead("raw-import", "OMO-Meta廣告", "名單表單-Autoturn");
  lead("social", "社群", "IG貼文");
  lead("phone", "電話進線");
  lead("referral", "轉介");
  lead("renewal", "線上轉線下");

  d.exec(MIGRATIONS.find((m) => m.id === 8)!.sql);

  const sources = d
    .prepare("SELECT name, grade, active FROM sources ORDER BY name")
    .all() as { name: string; grade: string; active: number }[];
  const byName = new Map(sources.map((s) => [s.name, { ...s }]));

  // The seven, active, with their grades.
  for (const [name, grade] of [
    ["OMO-Meta廣告", "C"], ["OMO-MGM", "MGM"], ["OMO-社群", "A"], ["OMO-官網", "A"],
    ["OMO-續約", "續"], ["無業績成交", "-"], ["Winning學校", "-"],
  ]) {
    assert.equal(byName.get(name)?.active, 1, `${name} active`);
    assert.equal(byName.get(name)?.grade, grade, `${name} grade`);
  }
  // Old ones: mapped and unused are gone; one still used is kept, switched off.
  for (const gone of ["FB廣告", "社群", "官網", "轉介", "線上轉介", "續約", "線上轉線下", "庫存名單", "部落客", "自訂來源"]) {
    assert.equal(byName.has(gone), false, `${gone} removed`);
  }
  assert.deepEqual(byName.get("電話進線"), { name: "電話進線", grade: "", active: 0 });

  const leads = new Map(
    (
      d
        .prepare(
          `SELECT l.name, s.name src, ss.name sub FROM leads l
             LEFT JOIN sources s ON s.id = l.source_id
             LEFT JOIN sub_sources ss ON ss.id = l.sub_source_id`,
        )
        .all() as { name: string; src: string; sub: string | null }[]
    ).map((r) => [r.name, { ...r }]),
  );
  assert.deepEqual(leads.get("converted-import"), { name: "converted-import", src: "OMO-Meta廣告", sub: "名單表單-Autoturn" });
  assert.deepEqual(leads.get("raw-import"), { name: "raw-import", src: "OMO-Meta廣告", sub: "名單表單-Autoturn" });
  // IG貼文 is not one of OMO-社群's sub-sources: moved, but not guessed at.
  assert.deepEqual(leads.get("social"), { name: "social", src: "OMO-社群", sub: null });
  assert.equal(leads.get("phone")?.src, "電話進線");
  assert.equal(leads.get("referral")?.src, "OMO-MGM");
  assert.equal(leads.get("renewal")?.src, "OMO-續約");

  const subs = d.prepare("SELECT COUNT(*) n FROM sub_sources").get() as { n: number };
  assert.equal(subs.n, 14);
});

test("migration 9 backfills when each lead got its current assistant", () => {
  const d = new DatabaseSync(":memory:");
  for (const m of MIGRATIONS.filter((m) => m.id < 9)) d.exec(m.sql);
  d.exec(`INSERT INTO users (id, email, name, password_hash, role, active, created_at, updated_at) VALUES
    (1,'a@x','A','x','admin',1,'${t}','${t}'), (2,'b@x','B','x','assistant',1,'${t}','${t}'), (3,'c@x','C','x','assistant',1,'${t}','${t}')`);
  const lead = (id: number, assistant: number | null, created: string) =>
    d.prepare("INSERT INTO leads (id, name, entry_date, assistant_id, created_at, updated_at) VALUES (?,?,?,?,?,?)")
      .run(id, `L${id}`, "2026-12-01", assistant, created, created);
  const audit = (lead: number, changes: string, at: string) =>
    d.prepare("INSERT INTO audit_log (user_id, lead_id, entity, action, changes, at) VALUES (1,?,?,?,?,?)")
      .run(lead, "lead", "update", changes, at);

  lead(1, 2, "2026-12-01T01:00:00.000Z"); // assigned on the form when created
  lead(2, 3, "2026-12-01T01:00:00.000Z"); // reassigned twice; the latest to C counts
  audit(2, JSON.stringify({ assistant_id: [null, 2] }), "2026-12-02T01:00:00.000Z");
  audit(2, JSON.stringify({ assistant_id: [2, 3] }), "2026-12-03T01:00:00.000Z");
  audit(2, JSON.stringify({ note: ["a", "b"] }), "2026-12-04T01:00:00.000Z");
  lead(3, null, "2026-12-01T01:00:00.000Z"); // nobody: stays empty

  d.exec(MIGRATIONS.find((m) => m.id === 9)!.sql);
  const at = (id: number) =>
    (d.prepare("SELECT assistant_assigned_at AS a FROM leads WHERE id = ?").get(id) as { a: string | null }).a;
  assert.equal(at(1), "2026-12-01T01:00:00.000Z");
  assert.equal(at(2), "2026-12-03T01:00:00.000Z");
  assert.equal(at(3), null);
});

test("migration 10 opens the dashboard to assistants without dropping other roles", () => {
  const sql = MIGRATIONS.find((m) => m.id === 10)!.sql;
  for (const [before, after] of [
    ["admin,sales", "admin,sales,assistant"],
    ["admin", "admin,assistant"], // an admin had narrowed it: still only adds
    ["admin, assistant", "admin, assistant"], // already there: untouched
  ]) {
    const d = new DatabaseSync(":memory:");
    d.exec("CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)");
    d.prepare("INSERT INTO settings VALUES ('dashboard_visibility', ?)").run(before);
    d.exec(sql);
    const { value } = d.prepare("SELECT value FROM settings").get() as { value: string };
    assert.equal(value, after, `from "${before}"`);
  }
});
