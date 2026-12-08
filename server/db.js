import pg from "pg";

const { Pool } = pg;

const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";

/** @type {pg.Pool | null} */
let pool = null;

export function isDatabaseConfigured() {
  return databaseUrl.length > 0;
}

export function getPool() {
  if (!isDatabaseConfigured()) {
    throw new Error("DATABASE_URL não configurada. Defina a connection string do Neon.");
  }
  if (!pool) {
    pool = new Pool({
      connectionString: databaseUrl,
      ssl: { rejectUnauthorized: true },
      max: 10,
    });
  }
  return pool;
}

/**
 * @template {Record<string, unknown>} T
 * @param {string} text
 * @param {unknown[]} [params]
 * @returns {Promise<T[]>}
 */
export async function sql(text, params = []) {
  const result = await getPool().query(text, params);
  return result.rows;
}

/**
 * @template {Record<string, unknown>} T
 * @param {string} text
 * @param {unknown[]} [params]
 * @returns {Promise<T | null>}
 */
export async function sqlOne(text, params = []) {
  const rows = await sql(text, params);
  return rows[0] ?? null;
}
