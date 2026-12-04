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
  ) {}

  private async __exec(s: InStatement): Promise<ResultSet> {
    const t0 = Date.now();
    try {
      const rs = await this.execFn(s);
      const shape = JSON.stringify(rs).slice(0, 260);
      __dbgLog.push(`OK@${t0} ${Date.now() - t0}ms rows=${rs.rows.length} aff=${rs.rowsAffected} cols=${(rs as { columns?: string[] }).columns?.length ?? "?"} :: ${__short(this.sql)} :: args=${typeof s === "string" ? "(raw)" : JSON.stringify(s.args)?.slice(0, 120)} :: shape=${shape}`);
      return rs;
    } catch (e) {
      __dbgLog.push(`ERR@${t0} ${Date.now() - t0}ms ${e instanceof Error ? e.message : String(e)} :: ${__short(this.sql)}`);
      throw e;
    }
  }

  async run(...args: (SqlParam | Record<string, SqlParam>)[]) {
    const rs = await this.__exec(this.__stmt(args));
    return { changes: Number(rs.rowsAffected), lastInsertRowid: rs.lastInsertRowid };
  }

  async get<T = unknown>(...args: (SqlParam | Record<string, SqlParam>)[]): Promise<T | undefined> {
    const rs = await this.__exec(this.__stmt(args));
    const row = rs.rows[0];
    // spread into a plain object so rows can cross RSC → client boundaries
    return row ? ({ ...(row as object) } as T) : undefined;
  }

  async all<T = unknown>(...args: (SqlParam | Record<string, SqlParam>)[]): Promise<T[]> {
    const rs = await this.__exec(this.__stmt(args));
    return rs.rows.map((r) => ({ ...(r as object) }) as T);
  }

  /** Un-parameterized calls go raw-string; bound calls go object form. */
  private __stmt(args: (SqlParam | Record<string, SqlParam>)[]): InStatement {
    const norm = normalizeArgs(args);
    if (Array.isArray(norm) ? norm.length === 0 : Object.keys(norm).length === 0) return this.sql;
    return { sql: this.sql, args: norm };
  }
}

const txStore = new AsyncLocalStorage<Db>();

/** TEMP DEBUG: per-process log of every statement execution (revert after diagnosis). */
export const __dbgLog: string[] = [];
export const __modInst = Math.random().toString(36).slice(2, 8);
const __clientIds = new WeakMap<object, number>();
let __clientSeq = 0;
function __clientTag(c: object): number {
  let n = __clientIds.get(c);
  if (n === undefined) {
    n = ++__clientSeq;
    __clientIds.set(c, n);
  }
  return n;
}
function __short(sql: string): string {
  return sql.replace(/\s+/g, " ").trim().slice(0, 400);
}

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
    const clientReady = this.clientReady;
    return new Stmt(async (s) => {
      const c = (await clientReady) as unknown as { execute: (x: InStatement) => Promise<ResultSet> };
      __dbgLog.push(`-> client#${__clientTag(c)} ${__short(typeof s === "string" ? s : s.sql)}`);
      return c.execute(s);
    }, sql);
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
  __dbgLog.push(`init#${__modInst} url=${DB_URL.slice(0, 90)} local=${IS_LOCAL_FILE}`);
  _init = (async () => {
    if (IS_LOCAL_FILE) fs.mkdirSync(path.dirname(LOCAL_PATH), { recursive: true });
    const client = createClient({
      url: DB_URL,
      authToken: DB_AUTH_TOKEN,
    });
    await client.executeMultiple(DDL);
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
  const ambient = txStore.getStore();
  if (!ambient) __dbgLog.push("getDb: shared");
  return ambient ?? new Db(init());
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
