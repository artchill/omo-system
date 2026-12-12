import { readdir, readFile } from "node:fs/promises";
import pg from "pg";

const migrations = new URL("../migrations/", import.meta.url);
const client = new pg.Client();
await client.connect();
try {
  await client.query("BEGIN");
  // All replicas serialize schema updates on their shared application database.
  await client.query("SELECT pg_advisory_xact_lock(934, 1)");
  await client.query(
    "CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())",
  );
  const { rows } = await client.query("SELECT name FROM schema_migrations");
  const applied = new Set(rows.map((row) => row.name));
  for (const name of (await readdir(migrations)).filter((n) => /^\d+-.+\.sql$/.test(n)).sort()) {
    if (applied.has(name)) continue;
    await client.query(await readFile(new URL(name, migrations), "utf8"));
    await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", [name]);
    console.log("Applied", name);
  }
  await client.query("COMMIT");
} catch (error) {
  await client.query("ROLLBACK");
  throw error;
} finally {
  await client.end();
}
