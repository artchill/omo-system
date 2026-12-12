import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { Pool, type PoolClient } from "pg";

const globals = globalThis as { __omoPool?: Pool };
function createPool() {
  const pool = new Pool({ max: 10, connectionTimeoutMillis: 5000 });
  // A primary switchover closes idle connections. pg replaces them on demand.
  pool.on("error", (error) => console.error("Idle PostgreSQL connection closed", error.message));
  return pool;
}

const pool = (globals.__omoPool ??= createPool());
const transaction = new AsyncLocalStorage<PoolClient>();

// The dynamic filter builders use positional question marks. Only application
// SQL is translated; argument values always go separately to the pg driver.
function query(sql: string, args: unknown[]) {
  let position = 0;
  return (transaction.getStore() ?? pool).query(
    sql.replace(/\?/g, () => `$${++position}`),
    args,
  );
}

export async function queryAll(sql: string, ...args: unknown[]) {
  return (await query(sql, args)).rows;
}

export async function queryOne(sql: string, ...args: unknown[]) {
  return (await query(sql, args)).rows[0];
}

export async function execute(sql: string, ...args: unknown[]) {
  await query(sql, args);
}

export async function insertId(sql: string, ...args: unknown[]): Promise<number> {
  const result = await query(sql + " RETURNING id", args);
  return result.rows[0].id;
}

export async function inTransaction<T>(work: () => Promise<T>): Promise<T> {
  if (transaction.getStore()) return work();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await transaction.run(client, work);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
