import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { drizzle as drizzlePg } from 'drizzle-orm/node-postgres';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import { Pool, type PoolConfig } from 'pg';
import { ensurePostgresSchema } from './bootstrap.ts';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
  var _pgSchemaInitPromise: Promise<void> | undefined;
  var _pgliteClient: PGlite | undefined;
  var _pgliteInitPromise: Promise<void> | undefined;
}

function resolveHostedPoolConfig(): PoolConfig | null {
  if (
    process.env.USE_EMBEDDED_DB === 'true' ||
    process.env.DISABLE_CLOUD_SQL === 'true'
  ) {
    return null;
  }

  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (databaseUrl) {
    const isLocalHost =
      databaseUrl.includes('localhost') ||
      databaseUrl.includes('127.0.0.1') ||
      databaseUrl.includes('sslmode=disable');
    return {
      connectionString: databaseUrl,
      ssl: isLocalHost ? undefined : { rejectUnauthorized: false },
      max: 10,
      connectionTimeoutMillis: 15000,
    };
  }

  const host = process.env.SQL_HOST?.trim();
  if (!host) return null;
  if (host.startsWith('/') && !fs.existsSync(path.join(host, '.s.PGSQL.5432'))) {
    return null;
  }

  return {
    host,
    user: process.env.SQL_USER,
    password: process.env.SQL_PASSWORD,
    database: process.env.SQL_DB_NAME,
    max: 10,
    connectionTimeoutMillis: 15000,
  };
}

const hostedPoolConfig = resolveHostedPoolConfig();
export const usingEmbeddedPostgres = !hostedPoolConfig;

export const createPool = () => {
  if (!global._postgresPool) {
    if (!hostedPoolConfig) {
      throw new Error('Hosted PostgreSQL configuration is not active.');
    }
    global._postgresPool = new Pool(hostedPoolConfig);

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle PostgreSQL pool client:', err);
    });
  }
  return global._postgresPool;
};

function getPgliteClient(): PGlite {
  if (!global._pgliteClient) {
    const dataDir = path.resolve(process.cwd(), '.fixgo-pgdata');
    global._pgliteClient = new PGlite(dataDir);
    global._pgliteInitPromise = ensurePostgresSchema(global._pgliteClient).catch((err) => {
      console.error('Failed to bootstrap local PostgreSQL schema:', err);
    });
  }
  return global._pgliteClient;
}

export async function ensureDbReady(): Promise<void> {
  if (usingEmbeddedPostgres) {
    getPgliteClient();
    if (global._pgliteInitPromise) {
      await global._pgliteInitPromise;
    }
    return;
  }

  if (!global._pgSchemaInitPromise) {
    const pool = createPool();
    global._pgSchemaInitPromise = ensurePostgresSchema(pool).catch((err) => {
      console.error('Failed to ensure external PostgreSQL schema:', err);
    });
  }
  await global._pgSchemaInitPromise;
}

export const db = usingEmbeddedPostgres
  ? (drizzlePglite(getPgliteClient(), { schema }) as unknown as ReturnType<
      typeof drizzlePg<typeof schema>
    >)
  : drizzlePg(createPool(), { schema });
