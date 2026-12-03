import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
  prismaInit?: Promise<void>;
};

// P10-05 (N10): SQLite under 20 overlapping writes was locking up and surfacing
// as P1008 "Socket timeout". Two levers:
//   1. one connection per client, so this process never puts two SQLite writers
//      on the file at once (Prisma can open NUM_CPUS*2+1 connections by default,
//      which the busy handler cannot rescue);
//   2. WAL + a busy timeout, so a lock waits briefly instead of failing.
function sqliteUrl(raw: string | undefined): string | undefined {
  if (!raw || !raw.startsWith("file:")) return raw;
  if (/[?&]connection_limit=/.test(raw)) return raw;
  return `${raw}${raw.includes("?") ? "&" : "?"}connection_limit=1`;
}

function createClient() {
  const url = sqliteUrl(process.env.DATABASE_URL);
  return new PrismaClient({
    log: ["error", "warn"],
    ...(url ? { datasourceUrl: url } : {}),
  });
}

export const db = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;

/**
 * Apply the SQLite pragmas this app relies on. `journal_mode=WAL` lives in the
 * database file, so it is set once per file; `busy_timeout` is per connection,
 * which is why the client above is pinned to a single connection.
 *
 * Idempotent and safe to call from anywhere; the promise is cached.
 */
export function initDb(client: PrismaClient = db): Promise<void> {
  if (globalForPrisma.prismaInit) return globalForPrisma.prismaInit;

  // `$queryRawUnsafe`, not `$executeRawUnsafe`: these pragmas report a row
  // (the new mode / timeout), and Prisma's execute path refuses any result.
  const run = (async () => {
    await client.$queryRawUnsafe(`PRAGMA journal_mode=WAL;`);
    await client.$queryRawUnsafe(`PRAGMA busy_timeout=10000;`);
  })();

  globalForPrisma.prismaInit = run.catch((err) => {
    // Never let a pragma failure take the app down (e.g. a read-only database
    // during `next build`); retry on the next call instead.
    globalForPrisma.prismaInit = undefined;
    throw err;
  });

  return globalForPrisma.prismaInit;
}

// Eagerly, once per process. The rejection is swallowed here because callers of
// initDb() get their own chance to handle it.
void initDb().catch(() => {});
