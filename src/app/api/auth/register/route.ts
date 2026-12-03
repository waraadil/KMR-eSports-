import { NextRequest, NextResponse } from "next/server";
import { getDb, newId, nowIso } from "@/db";
import { createSession, hashPassword } from "@/lib/auth";
import { registerSchema } from "@/lib/validators";
import { handleRouteError, jsonError } from "@/lib/api";
import { notifyUsers } from "@/lib/notify";
import { clientIp, rateLimit } from "@/lib/ratelimit";
import { randomAvatarColor } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    if (!(await rateLimit(`register:${clientIp(req)}`, 8, 60_000))) {
      return jsonError("Too many attempts. Wait a minute and retry.", 429);
    }
    const body = registerSchema.parse(await req.json());
    const db = getDb();

    const clash = await db
      .prepare("SELECT email, username FROM users WHERE email = ? OR username = ? COLLATE NOCASE")
      .get<{ email: string; username: string }>(body.email.toLowerCase(), body.username);
    if (clash) {
      return jsonError(
        clash.email === body.email.toLowerCase()
          ? "That email is already registered. Log in instead."
          : "That gamertag is taken. Try another.",
        409
      );
    }

    const id = newId("usr");
    const color = randomAvatarColor();
    await db
      .prepare(
        `INSERT INTO users (id, email, username, password_hash, role, avatar_color, bio, wallet_balance, created_at)
         VALUES (?, ?, ?, ?, 'PLAYER', ?, '', 0, ?)`
      )
      .run(id, body.email.toLowerCase(), body.username, hashPassword(body.password), color, nowIso());

    await notifyUsers(
      db,
      [id],
      "Welcome to KMR eSports",
      "Your account is live. Grab a slot in any open tournament — first one is on us if you pick a free-entry cup.",
      "system"
    );

    await createSession({ id, username: body.username, role: "PLAYER" }, { secure: req.nextUrl.protocol === "https:" });
    return NextResponse.json({ ok: true, username: body.username });
  } catch (err) {
    // Race: concurrent duplicate hit the UNIQUE constraint → 409, not 500 (C14).
    const msg = err instanceof Error ? err.message : String(err);
    if (/unique|constraint/i.test(msg)) {
      return jsonError("That email or gamertag is already registered.", 409);
    }
    return handleRouteError(err);
  }
}
