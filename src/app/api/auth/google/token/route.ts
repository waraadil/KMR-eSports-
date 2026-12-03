import { NextRequest, NextResponse } from "next/server";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { createSession } from "@/lib/auth";
import { findOrCreateGoogleUser, googleEnabled } from "@/lib/google";
import { handleRouteError, jsonError } from "@/lib/api";
import { clientIp, rateLimit } from "@/lib/ratelimit";

export const dynamic = "force-dynamic";

// Google's ID-token signing keys (rotated automatically; jose fetches/caches).
const jwks = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));

/**
 * Native app sign-in: the Android shell shows the phone's account picker and
 * posts the resulting Google ID token here. The token is verified against
 * Google's JWKS (signature + issuer + audience) — never trusted blindly.
 */
export async function POST(req: NextRequest) {
  try {
    if (!googleEnabled()) {
      return jsonError("Google sign-in isn't enabled.", 403);
    }
    if (!(await rateLimit(`gtoken:${clientIp(req)}`, 10, 60_000))) {
      return jsonError("Too many attempts. Wait a minute and retry.", 429);
    }

    const body = (await req.json()) as { idToken?: unknown };
    if (typeof body.idToken !== "string" || !body.idToken) {
      return jsonError("Missing ID token.", 400);
    }

    let email: string | undefined;
    let name = "";
    try {
      const { payload } = await jwtVerify(body.idToken, jwks, {
        issuer: ["https://accounts.google.com", "https://accounts.google.com/"],
        audience: process.env.GOOGLE_CLIENT_ID,
      });
      if (payload.email_verified) {
        email = typeof payload.email === "string" ? payload.email.toLowerCase() : undefined;
        name = typeof payload.name === "string" ? payload.name : "";
      }
    } catch {
      return jsonError("Sign-in verification failed.", 401);
    }
    if (!email) {
      return jsonError("Google account not verified.", 401);
    }

    const user = await findOrCreateGoogleUser({ email, emailVerified: true, name });
    await createSession(user, { secure: req.nextUrl.protocol === "https:" });
    return NextResponse.json({ ok: true, username: user.username });
  } catch (err) {
    return handleRouteError(err);
  }
}
