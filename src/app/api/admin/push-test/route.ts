import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { handleRouteError, jsonError } from "@/lib/api";
import { getDb } from "@/db";
import { pushEnabled, sendPushToUsers } from "@/lib/push";

export const dynamic = "force-dynamic";

/**
 * ADMIN: fire a test push at your own registered devices — the end-to-end
 * check after configuring FCM (phone should buzz within a second or two).
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session || session.role !== "ADMIN") return jsonError("Admin access required.", 403);
    if (!pushEnabled()) {
      return jsonError("Push is not configured yet (FCM_SERVICE_ACCOUNT is not set).", 400);
    }
    const db = getDb();
    const row = await db
      .prepare("SELECT COUNT(*) AS n FROM device_tokens WHERE user_id = ?")
      .get<{ n: number }>(session.sub);
    const devices = Number(row?.n ?? 0);
    if (devices === 0) {
      return jsonError("No registered devices for your account — open the app once first.", 400);
    }

    // Optional overrides so the admin can eyeball a realistic alert rather
    // than boilerplate. Body is read once — req.json() is single-use.
    const body = (await req.json().catch(() => null)) as { title?: unknown; body?: unknown } | null;
    const title =
      typeof body?.title === "string" && body.title.trim()
        ? body.title.trim().slice(0, 80)
        : "KMR eSports";
    const message =
      typeof body?.body === "string" && body.body.trim()
        ? body.body.trim().slice(0, 300)
        : "Push notifications are live 🎉";

    await sendPushToUsers([session.sub], {
      title,
      body: message,
      data: { kind: "test" },
    });
    return NextResponse.json({ ok: true, devices });
  } catch (err) {
    return handleRouteError(err);
  }
}
