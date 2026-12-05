import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/db";
import { getSession } from "@/lib/auth";
import { jsonError } from "@/lib/api";

export const dynamic = "force-dynamic";

/** TEMPORARY diagnostic: which rows does this instance actually see? */
export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session || session.role !== "ADMIN") return jsonError("Admin access required.", 403);

  const url = new URL(req.url);
  const id = url.searchParams.get("id") ?? "";
  const slug = url.searchParams.get("slug") ?? "";
  const db = getDb();

  const all = await db.prepare("SELECT id, slug, status FROM tournaments ORDER BY created_at").all();
  const byId = id
    ? await db.prepare("SELECT id, slug, status FROM tournaments WHERE id = ?").get(id)
    : null;
  const bySlug = slug
    ? await db.prepare("SELECT id, slug, status FROM tournaments WHERE slug = ?").get(slug)
    : null;
  const listLike = await db
    .prepare(
      `SELECT id, slug, status FROM tournaments t WHERE t.status != 'CANCELLED'
       ORDER BY CASE t.status WHEN 'LIVE' THEN 0 WHEN 'UPCOMING' THEN 1 ELSE 2 END, t.starts_at ASC`
    )
    .all();
  const games = await db.prepare("SELECT id FROM games").all();

  const raw = process.env.DATABASE_URL || process.env.TURSO_DATABASE_URL || "file:local";
  let dbHost = "unknown";
  try {
    dbHost = new URL(raw.replace(/^libsql/, "https")).host;
  } catch {
    dbHost = raw.startsWith("file:") ? "file:local" : "unparsable";
  }

  return NextResponse.json({
    dbHost,
    params: { id, slug },
    idLen: id.length,
    rowCount: all.length,
    all,
    listLike: listLike.length,
    byId,
    bySlug,
    games: games.length,
  });
}
