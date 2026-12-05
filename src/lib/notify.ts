import { newId, nowIso, type DbLike } from "@/db";
import { sendPushToUsers } from "@/lib/push";

/** Extra knobs for the push half of a notification (the in-app row is unchanged). */
export type NotifyPushOptions = {
  /** Structured fields merged into the FCM data payload (lobby timing…). */
  data?: Record<string, string>;
  /** Deliver data-only so the device renders the notification itself. */
  dataOnly?: boolean;
  /** Tray tag: later pushes with the same tag replace the notification. */
  tag?: string;
};

/** In-app notification to one or many users — plus a best-effort mobile push. */
export async function notifyUsers(
  db: DbLike,
  userIds: string[],
  title: string,
  body: string,
  kind: string,
  push?: NotifyPushOptions
): Promise<void> {
  for (const uid of userIds) {
    await db
      .prepare(
        `INSERT INTO notifications (id, user_id, title, body, kind, read, created_at)
         VALUES (?, ?, ?, ?, ?, 0, ?)`
      )
      .run(newId("ntf"), uid, title, body, kind, nowIso());
  }
  // Awaits a budget-bounded, never-throwing batch (no-op until
  // FCM_SERVICE_ACCOUNT is configured), so serverless doesn't freeze the
  // request before the send completes.
  await sendPushToUsers(userIds, {
    title,
    body,
    data: { kind, ...push?.data },
    ...(push?.dataOnly ? { dataOnly: true } : {}),
    ...(push?.tag ? { tag: push.tag } : {}),
  });
}

/** In-app notification to the admins (support pings, deposit/withdrawal queue…). */
export async function notifyAdmins(db: DbLike, title: string, body: string, kind: string): Promise<void> {
  // Organizers deliberately don't get admin pings - they see the queues in /admin.
  const admins = await db
    .prepare("SELECT id FROM users WHERE role = 'ADMIN'")
    .all<{ id: string }>();
  await notifyUsers(db, admins.map((a) => a.id), title, body, kind);
}
