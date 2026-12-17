import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
  var _dbStats:
    | {
        totalQueries: number;
        failedQueries: number;
        lastLatencyMs: number;
        lastError: string | null;
        lastErrorAt: number | null;
      }
    | undefined;
}

const dbStats = (global._dbStats ??= {
  totalQueries: 0,
  failedQueries: 0,
  lastLatencyMs: 0,
  lastError: null,
  lastErrorAt: null,
});

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool({
      host: process.env['SQL_HOST'],
      user: process.env['SQL_USER'],
      password: process.env['SQL_PASSWORD'],
      database: process.env['SQL_DB_NAME'],
      max: 20,
      min: 2,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
      statement_timeout: 15_000,
      allowExitOnIdle: false,
    });

    global._postgresPool.on('error', (err) => {
      dbStats.failedQueries += 1;
      dbStats.lastError = err.message;
      dbStats.lastErrorAt = Date.now();
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

const pool = createPool();
export const db = drizzle(pool, { schema });

export function getDbPoolTelemetry() {
  return {
    totalCount: pool.totalCount,
    idleCount: pool.idleCount,
    waitingCount: pool.waitingCount,
    maxConnections: 20,
    minConnections: 2,
    statementTimeoutMs: 15_000,
    totalQueries: dbStats.totalQueries,
    failedQueries: dbStats.failedQueries,
    lastLatencyMs: dbStats.lastLatencyMs,
    lastError: dbStats.lastError,
    lastErrorAt: dbStats.lastErrorAt,
  };
}

export async function withDbRetry<T>(
  operation: () => Promise<T>,
  maxAttempts = 3
): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const t0 = performance.now();
    dbStats.totalQueries += 1;
    try {
      const result = await operation();
      dbStats.lastLatencyMs = Number((performance.now() - t0).toFixed(2));
      return result;
    } catch (err) {
      lastErr = err;
      dbStats.failedQueries += 1;
      dbStats.lastError = err instanceof Error ? err.message : String(err);
      dbStats.lastErrorAt = Date.now();
      const msg = dbStats.lastError.toLowerCase();
      const transient =
        msg.includes('timeout') ||
        msg.includes('connection') ||
        msg.includes('econnreset') ||
        msg.includes('too many clients') ||
        msg.includes('terminating connection');
      if (!transient || attempt >= maxAttempts - 1) {
        throw err;
      }
      const backoffMs = Math.min(800, 80 * 2 ** attempt + Math.floor(Math.random() * 50));
      await new Promise((r) => setTimeout(r, backoffMs));
    }
  }
  throw lastErr;
}
