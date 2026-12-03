import { NextRequest, NextResponse } from "next/server";
import { createSession } from "@/lib/auth";
import {
  GOOGLE_STATE_COOKIE,
  exchangeCodeForProfile,
  findOrCreateGoogleUser,
  readOAuthState,
} from "@/lib/google";
import { safeNextPath } from "@/lib/utils";

export const dynamic = "force-dynamic";

/** Step 2: Google sends the user back here with a code. */
export async function GET(req: NextRequest) {
  const origin = req.nextUrl.origin;
  const fail = (reason: string) =>
    NextResponse.redirect(new URL(`/login?error=${reason}`, origin));

  try {
    const errorParam = req.nextUrl.searchParams.get("error");
    if (errorParam) return fail("google_cancelled");

    const code = req.nextUrl.searchParams.get("code");
    const stateRaw = req.nextUrl.searchParams.get("state");
    if (!code || !stateRaw) return fail("google_failed");

    // CSRF check: the state must match the cookie we set at step 1.
    const cookieState = req.cookies.get(GOOGLE_STATE_COOKIE)?.value;
    if (!cookieState || cookieState !== stateRaw) return fail("google_state");
    const state = readOAuthState(stateRaw);
    if (!state) return fail("google_state");

    const profile = await exchangeCodeForProfile(origin, code);
    if (!profile || !profile.email || !profile.emailVerified) {
      return fail("google_failed");
    }

    const user = await findOrCreateGoogleUser(profile);
    await createSession(user, { secure: origin.startsWith("https://") });

    const res = NextResponse.redirect(new URL(safeNextPath(state.next), origin));
    res.cookies.delete(GOOGLE_STATE_COOKIE);
    return res;
  } catch (err) {
    console.error("[KMR] Google OAuth callback failed:", err);
    return fail("google_failed");
  }
}
