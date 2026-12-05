import { getDb, nowIso, type DbLike } from "@/db";
import { notifyUsers } from "@/lib/notify";
import { formatDateTime, timeUntil } from "@/lib/format";
import { lobbyPhase } from "@/lib/lobby";

type LobbyTournament = {
  id: string;
  title: string;
  starts_at: string;
  room_id: string | null;
  room_password: string | null;
  status: string;
};

/**
 * Lobby countdown / reveal pushes, sent once per stage.
 *
 * T-20m: a data-only countdown push (the device renders a chronometer and
 * arms an alarm for T-5; credentials ride in the data payload only).
 * T-5m:  the room is open - credentials in the visible notification.
 *
 * Claimed through `lobby_pushes` so concurrent renders or the admin's manual
 * publish can never send the same stage twice.
 */
async function claimStage(db: DbLike, tournamentId: string, stage: "countdown" | "reveal"): Promise<boolean> {
  await db.prepare("INSERT OR IGNORE INTO lobby_pushes (tournament_id) VALUES (?)").run(tournamentId);
  const res = (await db
    .prepare(`UPDATE lobby_pushes SET ${stage}_sent = ? WHERE tournament_id = ? AND ${stage}_sent IS NULL`)
    .run(nowIso(), tournamentId)) as { changes?: number };
  return Number(res?.changes ?? 0) === 1;
}

async function registrants(db: DbLike, tournamentId: string): Promise<{ user_id: string }[]> {
  return db
    .prepare("SELECT user_id FROM registrations WHERE tournament_id = ? AND status = 'CONFIRMED'")
    .all<{ user_id: string }>(tournamentId);
}

/**
 * A normal notification, not a data-only one: OEMs like MIUI kill background
 * data handling unless the user fiddles with battery settings, while normal
 * messages are displayed by Play Services with no settings. Same tray tag for
 * both stages, so the T-5 reveal replaces the countdown in place.
 */
function lobbyTag(tournamentId: string): string {
  return `lobby_${tournamentId}`;
}

export async function pushLobbyCountdown(db: DbLike, t: LobbyTournament): Promise<void> {
  const startsAtMs = Date.parse(t.starts_at);
  if (!Number.isFinite(startsAtMs)) return;
  const title = `Lobby countdown — ${t.title}`;
  const bodyText = `Starts at ${formatDateTime(t.starts_at)} (${timeUntil(t.starts_at)}). Room ID and password at the 5-minute mark.`;
  for (const r of await registrants(db, t.id)) {
    await notifyUsers(db, [r.user_id], title, bodyText, "lobby_countdown", {
      tag: lobbyTag(t.id),
      data: { tournamentId: t.id, slug: "" },
    });
  }
}

export async function pushLobbyReveal(db: DbLike, t: LobbyTournament): Promise<void> {
  const bodyText = `${t.title} — the room is live. Room ID: ${t.room_id ?? ""}${
    t.room_password ? ` · Password: ${t.room_password}` : ""
  }. Join the lobby!`;
  for (const r of await registrants(db, t.id)) {
    await notifyUsers(db, [r.user_id], "Lobby is open", bodyText, "tournament", {
      tag: lobbyTag(t.id),
      data: { tournamentId: t.id },
    });
  }
}

/**
 * Send any due stage for one tournament. Called on the tournament page
 * render, so the push goes out as soon as anyone opens it after T-20/T-5
 * (serverless has no always-on timer).
 */
export async function sweepLobbyNotifications(t: LobbyTournament): Promise<void> {
  if (t.status !== "UPCOMING" && t.status !== "LIVE") return;
  if (!t.room_id) return;
  const startsAtMs = Date.parse(t.starts_at);
  if (!Number.isFinite(startsAtMs)) return;

  const db = getDb();
  const phase = lobbyPhase(startsAtMs);
  if (phase === "countdown") {
    if (await claimStage(db, t.id, "countdown")) await pushLobbyCountdown(db, t);
  } else if (phase === "reveal") {
    if (await claimStage(db, t.id, "reveal")) await pushLobbyReveal(db, t);
  }
}

export { claimStage };
