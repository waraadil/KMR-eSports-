import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { handleRouteError, jsonError } from "@/lib/api";
import { getDb } from "@/db";
import { pushEnabled, sendPushToUsers } from "@/lib/push";

export const dynamic = "force-dynamic";

/** ADMIN: which accounts actually have devices registered (diagnostic). */
export async function GET() {
  try {
    const session = await getSession();
    if (!session || session.role !== "ADMIN") return jsonError("Admin access required.", 403);
    const rows = await getDb()
      .prepare(
        `SELECT u.username, u.role, COUNT(d.token) AS devices
         FROM users u JOIN device_tokens d ON d.user_id = u.id
         GROUP BY u.id ORDER BY u.username`
      )
      .all<{ username: string; role: string; devices: number }>();
    return NextResponse.json({ ok: true, pushEnabled: pushEnabled(), users: rows });
  } catch (err) {
    return handleRouteError(err);
  }
}

/**
 * ADMIN: fire a test push at your own registered devices, or (broadcast)
 * at every player with a registered device.
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session || session.role !== "ADMIN") return jsonError("Admin access required.", 403);
    if (!pushEnabled()) {
      return jsonError("Push is not configured yet (FCM_SERVICE_ACCOUNT is not set).", 400);
    }

    // Optional overrides so the admin can eyeball a realistic alert rather
    // than boilerplate. Body is read once — req.json() is single-use.
    const body = (await req.json().catch(() => null)) as
      | { title?: unknown; body?: unknown; broadcast?: unknown; countdown?: unknown }
      | null;
    const title =
      typeof body?.title === "string" && body.title.trim()
        ? body.title.trim().slice(0, 80)
        : "KMR eSports";
    const message =
      typeof body?.body === "string" && body.body.trim()
        ? body.body.trim().slice(0, 300)
        : "Push notifications are live 🎉";

    const db = getDb();
    let userIds: string[];
    if (body?.broadcast === true) {
      const rows = await db
        .prepare("SELECT DISTINCT user_id FROM device_tokens")
        .all<{ user_id: string }>();
      userIds = rows.map((r) => r.user_id);
      if (userIds.length === 0) return jsonError("No registered devices yet.", 400);
    } else {
      const row = await db
        .prepare("SELECT COUNT(*) AS n FROM device_tokens WHERE user_id = ?")
        .get<{ n: number }>(session.sub);
      if (Number(row?.n ?? 0) === 0) {
        return jsonError("No registered devices for your account — open the app once first.", 400);
      }
      userIds = [session.sub];
    }

    // Countdown drill: a data-only payload shaped exactly like a real T-20
    // lobby push, so the device shows the chronometer and swaps it for the
    // (test) credentials at the T-5 reveal. Never touches a real tournament.
    if (body?.countdown === true) {
      const startsAtMs = Date.now() + 15 * 60_000;
      const revealAtMs = startsAtMs - 5 * 60_000;
      const title2 = "TEST lobby countdown";
      const body2 = "Test - this counts down, then reveals at the 5-minute mark.";
      await sendPushToUsers(userIds, {
        title: title2,
        body: body2,
        dataOnly: true,
        data: {
          kind: "lobby_countdown",
          tournamentId: "trn_test_countdown",
          tournamentTitle: "TEST countdown",
          startsAtMs: String(startsAtMs),
          revealAtMs: String(revealAtMs),
          roomId: "TESTROOM",
          roomPassword: "testpass",
          title: title2,
          body: body2,
        },
      });
      return NextResponse.json({ ok: true, users: userIds.length, countdown: true });
    }

    await sendPushToUsers(userIds, {
      title,
      body: message,
      data: { kind: "test" },
    });
    return NextResponse.json({ ok: true, users: userIds.length });
  } catch (err) {
    return handleRouteError(err);
  }
}
