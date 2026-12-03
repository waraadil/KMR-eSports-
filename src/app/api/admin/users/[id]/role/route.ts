import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { handleRouteError, jsonError } from "@/lib/api";
import { getDb } from "@/db";

export const dynamic = "force-dynamic";

const GRANTABLE = new Set(["PLAYER", "ORGANIZER"]);

/**
 * ADMIN: promote a PLAYER to ORGANIZER or demote back — no manual SQL.
 *
 * Guards: ADMIN-only caller, cannot change your own role, existing ADMINs are
 * never touched, and the body can only ever carry PLAYER/ORGANIZER — granting
 * ADMIN stays seed-only. The target's session picks the change up on their
 * next request because getSession() re-reads the role from the DB.
 */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const session = await getSession();
    if (!session || session.role !== "ADMIN") return jsonError("Admin access required.", 403);

    const body = (await req.json().catch(() => null)) as { role?: unknown } | null;
    const role = body?.role;
    if (typeof role !== "string" || !GRANTABLE.has(role)) {
      return jsonError("Role must be PLAYER or ORGANIZER.", 422);
    }
    if (params.id === session.sub) return jsonError("You cannot change your own role.", 422);

    const db = getDb();
    const target = await db
      .prepare("SELECT role FROM users WHERE id = ?")
      .get<{ role: string }>(params.id);
    if (!target) return jsonError("User not found.", 404);
    if (target.role === "ADMIN") {
      return jsonError("Admin roles are managed at the database level.", 422);
    }
    if (target.role === role) return NextResponse.json({ ok: true, id: params.id, role });

    await db.prepare("UPDATE users SET role = ? WHERE id = ?").run(role, params.id);
    return NextResponse.json({ ok: true, id: params.id, role });
  } catch (err) {
    return handleRouteError(err);
  }
}
