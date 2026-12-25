import { SignJWT, jwtVerify } from "jose";

export const SESSION_COOKIE = "kmr_session";
const SESSION_DAYS = 30;

// Tokens issued before this Unix timestamp are rejected. Bump when existing
// sessions need to be revoked (users simply sign in again).
const SESSION_MIN_IAT = 1798207000; // 2026-12-25T13:56:40Z

function secretKey(): Uint8Array {
  // Priority: explicit AUTH_SECRET → the Turso/DB token (high-entropy, injected
  // by the Vercel Turso integration — keeps production sessions secure with no
  // extra config) → insecure local-dev fallback.
  const secret =
    process.env.AUTH_SECRET ||
    process.env.DATABASE_AUTH_TOKEN ||
    process.env.TURSO_AUTH_TOKEN;
  if (!secret) {
    // Production must never sign with a published fallback — anyone could
    // forge an admin session. `next build` sets NODE_ENV=production too, so
    // allow the build phase (no sessions are signed while building).
    const building = process.env.NEXT_PHASE === "phase-production-build";
    if (process.env.NODE_ENV === "production" && !building) {
      throw new Error(
        "[KMR] AUTH_SECRET is not set — refusing to issue sessions with an insecure fallback. Set AUTH_SECRET (or DATABASE_AUTH_TOKEN)."
      );
    }
    return new TextEncoder().encode("kmr-dev-insecure-secret-change-me");
  }
  return new TextEncoder().encode(secret);
}

export type SessionPayload = {
  sub: string;
  username: string;
  role: "PLAYER" | "ORGANIZER" | "ADMIN";
};

export async function signSession(payload: SessionPayload): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setIssuer("kmr-esports")
    .setExpirationTime(`${SESSION_DAYS}d`)
    .sign(secretKey());
}

export async function verifySession(token: string | undefined): Promise<SessionPayload | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secretKey(), { issuer: "kmr-esports" });
    if (typeof payload.sub !== "string") return null;
    if (typeof payload.iat !== "number" || payload.iat < SESSION_MIN_IAT) return null;
    return {
      sub: payload.sub,
      username: String(payload.username ?? ""),
      role: (payload.role as SessionPayload["role"]) ?? "PLAYER",
    };
  } catch {
    return null;
  }
}

export const sessionCookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  // secure in production; opt out for HTTP-only dev/LAN testing (Capacitor localhost, C9).
  // shortcut: derive `secure` from the request protocol + require HTTPS in production for full correctness.
  secure: process.env.NODE_ENV === "production" && process.env.KMR_INSECURE_HTTP !== "1",
  path: "/",
  maxAge: SESSION_DAYS * 24 * 60 * 60,
};
