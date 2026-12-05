import { createClient, type Client, type InStatement, type InValue, type ResultSet } from "@libsql/client";
import { AsyncLocalStorage } from "node:async_hooks";
import path from "node:path";
import fs from "node:fs";
import crypto from "node:crypto";
import { DDL } from "./schema";

/**
 * Data layer over libSQL.
 *
 * - Local development: `file:./data/kmr.db` (default, zero config, offline).
 * - Production (Vercel): set DATABASE_URL=libsql://<db>.turso.io and
 *   DATABASE_AUTH_TOKEN — every serverless instance shares ONE persistent
 *   hosted database, so accounts, registrations and payments never vanish
 *   between requests.
 *
 * The public surface mirrors the old sync API (prepare → get/all/run) but is
 * async, plus async transactions with ambient nesting: a `db.transaction()`
 * called inside another transaction joins the ambient one instead of opening
 * a nested BEGIN (which remote drivers reject).
 */

export type SqlParam = null | number | bigint | string | Uint8Array;

const LOCAL_PATH = process.env.DATABASE_PATH?.startsWith("/")
  ? process.env.DATABASE_PATH
  : path.join(process.cwd(), process.env.DATABASE_PATH || "./data/kmr.db");

// Accept either our names or the ones Vercel's Turso integration injects.
const DB_URL =
  process.env.DATABASE_URL || process.env.TURSO_DATABASE_URL || `file:${LOCAL_PATH}`;
const DB_AUTH_TOKEN =
  process.env.DATABASE_AUTH_TOKEN || process.env.TURSO_AUTH_TOKEN || undefined;
const IS_LOCAL_FILE = DB_URL.startsWith("file:");

function normalizeArgs(args: (SqlParam | Record<string, SqlParam>)[]): InValue[] | Record<string, InValue> {
  // A single plain-object argument means named parameters (@id, @email, …).
  if (
    args.length === 1 &&
    typeof args[0] === "object" &&
    args[0] !== null &&
    !Array.isArray(args[0]) &&
    !(args[0] instanceof Uint8Array)
  ) {
    return args[0] as Record<string, InValue>;
  }
  return args as InValue[];
}

class Stmt {
  constructor(
    private execFn: (s: InStatement) => Promise<ResultSet>,
    private sql: string
  ) {
    // Normalise SQL: multi-line templates arrive `\n`-padded.
    this.sql = sql.trim();
  }

  async run(...args: (SqlParam | Record<string, SqlParam>)[]) {
    const rs = await this.execFn({ sql: this.sql, args: normalizeArgs(args) });
    return { changes: Number(rs.rowsAffected), lastInsertRowid: rs.lastInsertRowid };
  }

  async get<T = unknown>(...args: (SqlParam | Record<string, SqlParam>)[]): Promise<T | undefined> {
    const rs = await this.execFn({ sql: this.sql, args: normalizeArgs(args) });
    const row = rs.rows[0];
    // spread into a plain object so rows can cross RSC → client boundaries
    return row ? ({ ...(row as object) } as T) : undefined;
  }

  async all<T = unknown>(...args: (SqlParam | Record<string, SqlParam>)[]): Promise<T[]> {
    const rs = await this.execFn({ sql: this.sql, args: normalizeArgs(args) });
    return rs.rows.map((r) => ({ ...(r as object) }) as T);
  }
}

const txStore = new AsyncLocalStorage<Db>();

/** Minimal structural surface used by the seed (satisfied by Db and BatchDb). */
export type StmtLike = {
  run(...args: (SqlParam | Record<string, SqlParam>)[]): Promise<unknown>;
  get<T = unknown>(...args: (SqlParam | Record<string, SqlParam>)[]): Promise<T | undefined>;
  all<T = unknown>(...args: (SqlParam | Record<string, SqlParam>)[]): Promise<T[]>;
};
export type DbLike = {
  prepare(sql: string): StmtLike;
  transaction<T>(fn: (db: DbLike) => Promise<T>): Promise<T>;
};

export class Db {
  constructor(private clientReady: Promise<Client>) {}

  prepare(sql: string): Stmt {
    return new Stmt(async (s) => (await this.clientReady).execute(s), sql);
  }

  /**
   * Async serialised transaction. Nested calls (inside another transaction's
   * async context) reuse the ambient transaction. In-process transactions are
   * serialised behind a mutex; SQLITE_BUSY from the remote server is retried.
   */
  async transaction<T>(fn: (db: Db) => Promise<T>): Promise<T> {
    const ambient = txStore.getStore();
    if (ambient) return fn(ambient);

    const prev = Db.mutex;
    let release!: () => void;
    Db.mutex = new Promise<void>((r) => (release = r));
    await prev;

    try {
      return await withRetry(async () => {
        const client = await this.clientReady;
        const tx = await client.transaction("write");
        const txDb = new Db(Promise.resolve(tx as unknown as Client));
        try {
          const out = await txStore.run(txDb, () => fn(txDb));
          await tx.commit();
          return out;
        } catch (err) {
          await tx.rollback().catch(() => {});
          throw err;
        }
      });
    } finally {
      release();
    }
  }

  private static mutex: Promise<void> = Promise.resolve();
}

async function withRetry<T>(fn: () => Promise<T>, attempts = 4): Promise<T> {
  let lastErr: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      if (!/busy|locked|deadlock/i.test(msg)) throw err;
      await new Promise((r) => setTimeout(r, 60 * 2 ** i + Math.random() * 40));
    }
  }
  throw lastErr;
}

let _init: Promise<Client> | null = null;

function init(): Promise<Client> {
  if (_init) return _init;
  _init = (async () => {
    if (IS_LOCAL_FILE) fs.mkdirSync(path.dirname(LOCAL_PATH), { recursive: true });
    const client = createClient({
      url: DB_URL,
      authToken: DB_AUTH_TOKEN,
      // Next.js patches global fetch and caches it by default (Data Cache).
      // The libSQL HTTP client goes through fetch, so a query answered once
      // could be replayed for days with stale rows (this caused phantom
      // tournaments / empty lists on RSC navigation renders). Force every
      // database request past the cache.
      fetch: ((input: RequestInfo | URL, init?: RequestInit) =>
        fetch(input, { ...init, cache: "no-store" })) as typeof fetch,
    });
    await client.executeMultiple(DDL);
    // Additive migration: existing DBs predate users.avatar; ignore if already present.
    try { await client.execute("ALTER TABLE users ADD COLUMN avatar TEXT"); } catch { /* already exists */ }
    try { await client.execute("ALTER TABLE deposits ADD COLUMN remark TEXT NOT NULL DEFAULT ''"); } catch { /* already exists */ }
    // One UTR can fund at most one deposit claim. Guarded: if legacy duplicate
    // rows exist the index can't be built, and the API check still applies.
    try { await client.execute("CREATE UNIQUE INDEX IF NOT EXISTS idx_dep_utr ON deposits(utr)"); } catch { /* duplicates */ }
    await maybeAutoSeed(client);
    return client;
  })();
  return _init;
}

/**
 * Queues seed writes and flushes them in a few batched transactions instead
 * of hundreds of round trips — keeps cold-start seeding far under serverless
 * time limits. Reads flush the queue first so the seed's SELECTs stay correct.
 */
class BatchDb implements DbLike {
  private queue: InStatement[] = [];
  constructor(private client: Client) {}

  prepare(sql: string): StmtLike {
    return {
      run: async (...args) => {
        this.queue.push({ sql, args: normalizeArgs(args) });
      },
      get: async <T = unknown>(...args: (SqlParam | Record<string, SqlParam>)[]) => {
        await this.flush();
        const rs = await this.client.execute({ sql, args: normalizeArgs(args) });
        return rs.rows[0] ? ({ ...(rs.rows[0] as object) } as T) : undefined;
      },
      all: async <T = unknown>(...args: (SqlParam | Record<string, SqlParam>)[]) => {
        await this.flush();
        const rs = await this.client.execute({ sql, args: normalizeArgs(args) });
        return rs.rows.map((r) => ({ ...(r as object) }) as T);
      },
    };
  }

  private async flush() {
    while (this.queue.length) {
      const chunk = this.queue.splice(0, 300);
      await this.client.batch(chunk, "write");
    }
  }

  async transaction<T>(fn: (db: DbLike) => Promise<T>): Promise<T> {
    const out = await fn(this);
    await this.flush();
    return out;
  }
}

async function maybeAutoSeed(client: Client): Promise<void> {
  if (process.env.KMR_AUTOSEED === "0") return;
  const rs = await client.execute("SELECT COUNT(*) c FROM users");
  const populated = Number(rs.rows[0]?.c ?? 0) > 0;
  try {
    const { seedCore, ensureAdmin, purgeDemoData } = await import("./seed-core");
    if (populated) {
      // Existing data — purge any pre-production demo content once, then
      // guarantee an admin login exists (self-heal).
      await purgeDemoData(client);
      await ensureAdmin(new Db(Promise.resolve(client)));
      return;
    }
    console.log(`[KMR] empty database (${IS_LOCAL_FILE ? "local file" : "remote"}) — running seed…`);
    await seedCore(new BatchDb(client));
    console.log("[KMR] seed complete");
  } catch (err) {
    // Concurrent cold starts may race the seed — unique constraints reject the
    // duplicate run; the winner's data stands.
    console.warn("[KMR] startup seed/purge failed:", err);
  }
}

/** Returns the ambient transaction's Db when inside one, else the shared Db. */
export function getDb(): Db {
  return txStore.getStore() ?? new Db(init());
}

/** Raw initialized libSQL client (DDL + startup tasks already ran). */
export function getRawClient(): Promise<Client> {
  return init();
}

export function newId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(9).toString("hex")}`;
}

export function nowIso(): string {
  return new Date().toISOString();
}
