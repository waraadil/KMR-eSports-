import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser, checkPassword, hashPassword } from "@/lib/auth";
import { getDb } from "@/db";
import { jsonError } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ ok: false }, { status: 401 });
  return NextResponse.json({ ok: true, user });
}

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
const USERNAME = /^[a-zA-Z0-9_]{3,20}$/;
const AVATAR_MAX = 512 * 1024; // base64 data-URI cap (no external blob storage)

export async function PATCH(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return jsonError("Unauthorized", 401);

  let body: {
    username?: unknown;
    bio?: unknown;
    avatar_color?: unknown;
    avatar?: unknown;
    currentPassword?: unknown;
    newPassword?: unknown;
  };
  try {
    body = await req.json();
  } catch {
    return jsonError("Invalid JSON", 400);
  }

  const db = getDb();
  const sets: string[] = [];
  const params: (string | null)[] = [];

  if (body.username !== undefined) {
    const username = String(body.username).trim();
    if (!USERNAME.test(username)) return jsonError("Username must be 3–20 letters, numbers or underscores.", 400);
    if (username.toLowerCase() !== user.username.toLowerCase()) {
      const clash = await db
        .prepare("SELECT 1 x FROM users WHERE username = ? AND id != ?")
        .get<{ x: number }>(username, user.id);
      if (clash) return jsonError("That username is taken.", 409);
    }
    sets.push("username = ?");
    params.push(username);
  }

  if (body.bio !== undefined) {
    const bio = String(body.bio);
    if (bio.length > 280) return jsonError("Bio must be 280 characters or fewer.", 400);
    sets.push("bio = ?");
    params.push(bio);
  }

  if (body.avatar_color !== undefined) {
    const color = String(body.avatar_color);
    if (!HEX_COLOR.test(color)) return jsonError("Invalid color.", 400);
    sets.push("avatar_color = ?");
    params.push(color);
  }

  if (body.avatar !== undefined) {
    if (body.avatar === null || body.avatar === "") {
      sets.push("avatar = ?");
      params.push(null);
    } else {
      const avatar = String(body.avatar);
      if (!/^data:image\/(png|jpe?g|webp|gif);base64,/.test(avatar)) return jsonError("Unsupported image.", 400);
      if (avatar.length > AVATAR_MAX) return jsonError("Image too large (max ~512KB).", 400);
      sets.push("avatar = ?");
      params.push(avatar);
    }
  }

  if (body.currentPassword !== undefined || body.newPassword !== undefined) {
    const currentPassword = String(body.currentPassword ?? "");
    const newPassword = String(body.newPassword ?? "");
    if (newPassword.length < 8) return jsonError("New password must be at least 8 characters.", 400);
    const row = await db.prepare("SELECT password_hash FROM users WHERE id = ?").get<{ password_hash: string }>(user.id);
    if (!row || !checkPassword(currentPassword, row.password_hash)) return jsonError("Current password is incorrect.", 403);
    sets.push("password_hash = ?");
    params.push(hashPassword(newPassword));
  }

  if (sets.length === 0) return jsonError("Nothing to update.", 400);

  params.push(user.id);
  await db.prepare(`UPDATE users SET ${sets.join(", ")} WHERE id = ?`).run(...params);

  const updated = await getCurrentUser();
  return NextResponse.json({ ok: true, user: updated });
}
