import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import { getDb } from "@/db";
import { SESSION_COOKIE, signSession, verifySession, sessionCookieOptions, type SessionPayload } from "./jwt";

export type SafeUser = {
  id: string;
  email: string;
  username: string;
  role: "PLAYER" | "ORGANIZER" | "ADMIN";
  avatar_color: string;
  avatar: string | null;
  bio: string;
  wallet_balance: number;
  created_at: string;
};

export function hashPassword(password: string): string {
  return bcrypt.hashSync(password, 10);
}

export function checkPassword(password: string, hash: string): boolean {
  try {
    return bcrypt.compareSync(password, hash);
  } catch {
    return false;
  }
}

export async function createSession(
  user: { id: string; username: string; role: SafeUser["role"] },
  opts?: { secure?: boolean }
) {
  const token = await signSession({ sub: user.id, username: user.username, role: user.role });
  // C9 full: `secure` reflects the actual transport (caller passes req protocol),
  // falling back to the env default; KMR_INSECURE_HTTP always forces it off.
  const secure = (opts?.secure || sessionCookieOptions.secure) && process.env.KMR_INSECURE_HTTP !== "1";
  cookies().set(SESSION_COOKIE, token, { ...sessionCookieOptions, secure });
}

export function destroySession() {
  cookies().delete(SESSION_COOKIE);
}

/** JWT-only identity check — for callers that fetch the full user row anyway. */
async function verifyIdentity(): Promise<SessionPayload | null> {
  const token = cookies().get(SESSION_COOKIE)?.value;
  return verifySession(token);
}

export async function getSession(): Promise<SessionPayload | null> {
  const payload = await verifyIdentity();
  if (!payload) return null;
  // Role is authorization data, but the session JWT lives 30 days — re-read
  // it so an admin's promote/demote takes effect on the target's very next
  // request instead of after a re-login. Identity (sub/username) stays JWT-only.
  const row = await getDb()
    .prepare("SELECT role FROM users WHERE id = ?")
    .get<{ role: SessionPayload["role"] }>(payload.sub);
  if (!row) return null; // account deleted — its session dies with it
  return { ...payload, role: row.role };
}

export async function getCurrentUser(): Promise<SafeUser | null> {
  const payload = await verifyIdentity();
  if (!payload) return null;
  const db = getDb();
  const user = await db
    .prepare(
      "SELECT id, email, username, role, avatar_color, avatar, bio, wallet_balance, created_at FROM users WHERE id = ?"
    )
    .get<SafeUser>(payload.sub);
  return user ?? null;
}

/** For server-rendered pages — redirects when unauthenticated. */
export async function requireUser(nextPath = "/dashboard"): Promise<SafeUser> {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(nextPath)}`);
  return user;
}

export async function requireAdmin(): Promise<SafeUser> {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=/admin`);
  if (user.role !== "ADMIN" && user.role !== "ORGANIZER") redirect("/dashboard");
  return user;
}
