import { getDb } from "@/db";
import { listTournaments } from "@/db/queries";

export const dynamic = "force-dynamic";

/** TEMPORARY diagnostic: does this render see the same DB as /api/debug? */
export default async function DebugPage({
  searchParams,
}: {
  searchParams: { [k: string]: string | string[] | undefined };
}) {
  const db = getDb();
  const all = await db.prepare("SELECT id, slug, status FROM tournaments ORDER BY created_at").all();
  const list = await listTournaments();
  const listIds = list.map((t) => `${t.id}:${t.slug}:${t.status}`);
  const raw = process.env.DATABASE_URL || process.env.TURSO_DATABASE_URL || "file:local";
  let dbHost = "unknown";
  try {
    dbHost = new URL(raw.replace(/^libsql/, "https")).host;
  } catch {
    dbHost = raw.startsWith("file:") ? "file:local" : "unparsable";
  }
  const envKeys = Object.keys(process.env)    .filter((k) => /DATABASE|TURSO|LIBSQL|DB_URL/i.test(k))
    .sort();
  const nonce = Math.random().toString(36).slice(2, 8);
  const sp = JSON.stringify(searchParams ?? {});

  return (
    <main className="p-8 font-mono text-sm text-white">
      <h1 className="mb-4 text-xl font-bold">debug-page</h1>
      <p>nonce: {nonce}</p>
      <p>dbHost: {dbHost}</p>
      <p>rowCount: {all.length}</p>
      <p>listIds: {listIds.join(", ") || "none"}</p>
      <p>searchParams: {sp}</p>
      <p>envKeys: {envKeys.join(", ") || "none"}</p>
      <p>
        envValues:{" "}
        {envKeys
          .map((k) =>
            /TOKEN|SECRET|KEY|AUTH/i.test(k)
              ? `${k}=${process.env[k] ? "set" : "unset"}`
              : `${k}=${(process.env[k] || "").slice(0, 40)}`
          )
          .join(" | ")}
      </p>
      <pre>{JSON.stringify(all, null, 2)}</pre>
    </main>
  );
}
