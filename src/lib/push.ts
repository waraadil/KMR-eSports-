import { SignJWT, importPKCS8 } from "jose";
import { getRawClient } from "@/db";

/**
 * Firebase Cloud Messaging sender (HTTP v1 API).
 *
 * Configured by ONE env var, `FCM_SERVICE_ACCOUNT` — the JSON of a Firebase
 * service account (project_id is read from it). Until it is set every helper
 * here is a no-op, so the feature ships dark and never breaks callers.
 *
 * All sends are best-effort: bounded by a single batch timeout, failures are
 * logged (never thrown), and tokens FCM reports as dead are pruned so we stop
 * sending into the void.
 */

type ServiceAccount = { project_id: string; client_email: string; private_key: string };

export type PushPayload = {
  title: string;
  body: string;
  data?: Record<string, string>;
  /**
   * Send as a data-only message: no `notification` block, so the Firebase SDK
   * never displays it itself and `onMessageReceived` runs in BOTH foreground
   * and background. Required whenever the device must *act* on the payload
   * instead of just showing title/body — the lobby countdown builds its own
   * chronometer notification and arms the T-5 reveal alarm.
   */
  dataOnly?: boolean;
  /**
   * Tray tag: a later push with the same tag replaces this notification
   * (the T-20 countdown becomes the T-5 reveal in place).
   */
  tag?: string;
};

/**
 * Notification channel created by the Android shell (PushPlugin.ensureChannel).
 * Duplicated here because the server and the device only ever meet over the
 * wire — keep the two literals identical.
 */
export const FCM_CHANNEL_ID = "kmr_updates";

/** One batch gets one wall-clock budget covering the token exchange + sends. */
const BATCH_BUDGET_MS = 6_000;

function serviceAccount(): ServiceAccount | null {
  const raw = process.env.FCM_SERVICE_ACCOUNT;
  if (!raw) return null;
  try {
    const sa = JSON.parse(raw) as ServiceAccount;
    if (!sa.project_id || !sa.client_email || !sa.private_key) return null;
    return sa;
  } catch {
    return null;
  }
}

export function pushEnabled(): boolean {
  return serviceAccount() !== null;
}

/** Pure: the FCM HTTP v1 request body for one message. */
export function buildFcmMessage(token: string, payload: PushPayload) {
  return {
    message: {
      token,
      // A `notification` block makes it a notification message: FCM displays
      // it itself in the background and onMessageReceived never fires there —
      // exactly what the countdown must NOT be.
      ...(payload.dataOnly
        ? {}
        : { notification: { title: payload.title, body: payload.body } }),
      ...(payload.data ? { data: payload.data } : {}),
      android: {
        priority: "high",
        // MUST match PushPlugin.CHANNEL_ID / the manifest meta-data: the
        // channel has to exist on the device (created on app start) or the
        // system tray drops the notification without a word.
        notification: {
          channel_id: FCM_CHANNEL_ID,
          ...(payload.tag ? { tag: payload.tag } : {}),
        },
      },
    },
  };
}

/** Pure: should a failed send drop the token, or keep it for next time? */
export function classifyFcmFailure(status: string, message: string): "prune" | "retry" {
  if (status === "NOT_FOUND" || status === "UNREGISTERED") return "prune";
  if (/registration token/i.test(message)) return "prune";
  return "retry";
}

let cachedToken: { value: string; expiresAt: number } | null = null;

async function accessToken(sa: ServiceAccount, signal: AbortSignal): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) return cachedToken.value;
  const key = await importPKCS8(sa.private_key, "RS256");
  const assertion = await new SignJWT({
    scope: "https://www.googleapis.com/auth/firebase.messaging",
  })
    .setProtectedHeader({ alg: "RS256" })
    .setIssuer(sa.client_email)
    .setAudience("https://oauth2.googleapis.com/token")
    .setIssuedAt()
    .setExpirationTime("3600s")
    .sign(key);

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
    signal,
  });
  if (!res.ok) throw new Error(`FCM token exchange failed (${res.status})`);
  const data = (await res.json()) as { access_token: string; expires_in: number };
  cachedToken = {
    value: data.access_token,
    expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000,
  };
  return cachedToken.value;
}

async function sendOne(
  sa: ServiceAccount,
  access: string,
  token: string,
  payload: PushPayload,
  signal: AbortSignal,
): Promise<"ok" | "prune" | "failed"> {
  const res = await fetch(
    `https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${access}`, "Content-Type": "application/json" },
      body: JSON.stringify(buildFcmMessage(token, payload)),
      signal,
    },
  );
  if (res.ok) return "ok";
  const err = (await res.json().catch(() => ({}))) as {
    error?: { status?: string; message?: string };
  };
  return classifyFcmFailure(err.error?.status ?? "", err.error?.message ?? "") === "prune"
    ? "prune"
    : "failed";
}

/**
 * Best-effort push to every registered device of the given users.
 * Never throws; no-op when unconfigured or nobody has a token.
 */
export async function sendPushToUsers(userIds: string[], payload: PushPayload): Promise<void> {
  const sa = serviceAccount();
  if (!sa || userIds.length === 0) return;
  try {
    const signal = AbortSignal.timeout(BATCH_BUDGET_MS);
    const client = await getRawClient();
    const ph = userIds.map(() => "?").join(",");
    const rs = await client.execute({
      sql: `SELECT token FROM device_tokens WHERE user_id IN (${ph})`,
      args: userIds,
    });
    const tokens = rs.rows.map((r) => String(r.token));
    if (tokens.length === 0) return;

    const access = await accessToken(sa, signal);
    const outcomes = await Promise.allSettled(
      tokens.map((t) => sendOne(sa, access, t, payload, signal)),
    );

    for (let i = 0; i < outcomes.length; i++) {
      const out = outcomes[i];
      if (out.status === "fulfilled" && out.value === "prune") {
        await client.execute({ sql: "DELETE FROM device_tokens WHERE token = ?", args: [tokens[i]] });
      } else if (out.status === "rejected") {
        console.warn(`[KMR push] send failed for ${tokens[i].slice(0, 16)}…:`, out.reason);
      } else if (out.value === "failed") {
        console.warn(`[KMR push] FCM rejected ${tokens[i].slice(0, 16)}… (kept for retry)`);
      }
    }
  } catch (err) {
    // Push is a side channel — a Google outage must never break the caller.
    console.warn("[KMR push] batch skipped:", err);
  }
}
