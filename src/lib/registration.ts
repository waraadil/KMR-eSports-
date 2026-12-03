import { getDb, newId, nowIso } from "@/db";
import { notifyUsers } from "@/lib/notify";
import type { TournamentWithMeta } from "@/db/queries";

export class RegistrationError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

/**
 * Creates a confirmed registration inside a serialised transaction.
 * Re-validates slot availability at write time so two concurrent payments
 * can never overbook a lobby.
 */
export async function completeRegistration(opts: {
  tournament: TournamentWithMeta;
  userId: string;
  username: string;
  ign: string;
  teamName?: string | null;
}): Promise<{ registrationId: string }> {
  const db = getDb();
  const { tournament, userId, ign, teamName } = opts;

  if (tournament.status !== "UPCOMING" && tournament.status !== "LIVE") {
    throw new RegistrationError("This tournament is no longer accepting registrations.", 409);
  }

  return db.transaction(async (tx) => {
    const existing = await tx
      .prepare(
        "SELECT id FROM registrations WHERE tournament_id = ? AND user_id = ? AND status = 'CONFIRMED'"
      )
      .get(tournament.id, userId);
    if (existing) throw new RegistrationError("You already have a slot in this tournament.", 409);

    const id = newId("reg");
    // Atomic capacity check + insert (C4): one statement can't overbook,
    // even across serverless instances sharing a remote DB.
    const inserted = await tx
      .prepare(
        `INSERT INTO registrations (id, tournament_id, user_id, team_name, ign, status, created_at)
         SELECT ?, ?, ?, ?, ?, 'CONFIRMED', ?
         WHERE (SELECT COUNT(*) FROM registrations WHERE tournament_id = ? AND status = 'CONFIRMED') < ?`
      )
      .run(id, tournament.id, userId, teamName || null, ign, nowIso(), tournament.id, tournament.max_slots)
      .catch((err: unknown) => {
        // UNIQUE(tournament_id, user_id) → already registered (C13)
        const msg = err instanceof Error ? err.message : String(err);
        if (/unique|constraint/i.test(msg)) throw new RegistrationError("You already have a slot in this tournament.", 409);
        throw err;
      });
    if (inserted.changes !== 1) {
      throw new RegistrationError("Lobby is full — all slots are taken.", 409);
    }

    await notifyUsers(
      tx,
      [userId],
      `You're in — ${tournament.title}`,
      tournament.status === "LIVE"
        ? "The lobby is live. Room details are on the tournament page — get in now!"
        : "Slot locked. Room ID & password appear on the tournament page 15 minutes before start.",
      "tournament"
    );

    return { registrationId: id };
  });
}
