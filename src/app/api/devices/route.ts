import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { handleRouteError, jsonError } from "@/lib/api";
import { getDb, nowIso } from "@/db";
import { rateLimit } from "@/lib/ratelimit";

export const dynamic = "force-dynamic";

type DeviceBody = { token?: unknown; platform?: unknown };

/** Body is single-use — parse once, then validate each field. */
async function bodyOf(req: NextRequest): Promise<DeviceBody | null> {
  return (await req.json().catch(() => null)) as DeviceBody | null;
}

function validToken(body: DeviceBody | null): string | null {
  const token = typeof body?.token === "string" ? body.token.trim() : "";
  // Real FCM tokens are long; reject junk before it reaches the table.
  return token.length >= 20 && token.length <= 4096 ? token : null;
}

/** Register (or refresh) this device's FCM token for the signed-in user. */
export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return jsonError("Unauthorized.", 401);
    if (!(await rateLimit(`devices:${session.sub}`, 20, 60_000))) {
      return jsonError("Too many attempts. Wait a minute and retry.", 429);
    }
    const body = await bodyOf(req);
    const token = validToken(body);
    if (!token) return jsonError("Invalid device token.", 422);
    const platform =
      typeof body?.platform === "string" && body.platform.length <= 20 ? body.platform : "android";

    const db = getDb();
    // Token is the PK: the same device re-logging in re-points it at the new
    // account, so one token can never notify two users at once.
    await db
      .prepare(
        `INSERT INTO device_tokens (token, user_id, platform, created_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(token) DO UPDATE SET user_id = excluded.user_id, platform = excluded.platform`
      )
      .run(token, session.sub, platform, nowIso());
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleRouteError(err);
  }
}

/** Unregister a device token — called on logout so pushes stop. */
export async function DELETE(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return jsonError("Unauthorized.", 401);
    const token = validToken(await bodyOf(req));
    if (!token) return jsonError("Invalid device token.", 422);
    const db = getDb();
    // Scoped to the caller: you can only unbind your own devices.
    await db.prepare("DELETE FROM device_tokens WHERE token = ? AND user_id = ?").run(token, session.sub);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleRouteError(err);
  }
}
