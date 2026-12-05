import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/db";
import { getSession } from "@/lib/auth";
import { handleRouteError, jsonError } from "@/lib/api";
import { notifyUsers } from "@/lib/notify";
import { lobbyPhase, lobbyRevealAtMs, LOBBY_PUBLISH_WINDOW_MS } from "@/lib/lobby";
import { timeUntil } from "@/lib/format";
import { refundWalletEntries } from "@/lib/refunds";
import { z } from "zod";

export const dynamic = "force-dynamic";

const patchSchema = z.object({
  status: z.enum(["UPCOMING", "LIVE", "COMPLETED", "CANCELLED"]).optional(),
  roomId: z.string().max(80).nullable().optional(),
  roomPassword: z.string().max(80).nullable().optional(),
  streamUrl: z.string().url().max(300).nullable().optional(),
  featured: z.boolean().optional(),
  /** Publish the lobby: notify every confirmed registrant that room details are live. */
  notifyRoom: z.boolean().optional(),
  // Full details edit (same constraints as creation).
  title: z.string().min(4).max(80).optional(),
  gameId: z.string().min(1).optional(),
  description: z.string().min(10).max(2000).optional(),
  format: z.string().min(1).max(24).optional(),
  mode: z.string().max(24).optional(),
  map: z.string().max(60).optional(),
  platform: z.enum(["Mobile", "PC", "Console"]).optional(),
  entryFeePaise: z.number().int().min(0).max(10_000_000).optional(),
  prizePoolPaise: z.number().int().min(0).max(1_000_000_000).optional(),
  maxSlots: z.number().int().min(2).max(512).optional(),
  startsAt: z.string().min(4).optional(),
  rules: z.array(z.string().max(300)).max(12).optional(),
});

/** Admin/organizer: update lifecycle status, room credentials, stream link. */
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const session = await getSession();
    if (!session || (session.role !== "ADMIN" && session.role !== "ORGANIZER")) {
      return jsonError("Organizer access required.", 403);
    }
    const body = patchSchema.parse(await req.json());
    const db = getDb();

    const tournament = await db
      .prepare("SELECT id, status, title, starts_at, room_id, room_password FROM tournaments WHERE id = ?")
      .get<{
        id: string;
        status: string;
        title: string;
        starts_at: string;
        room_id: string | null;
        room_password: string | null;
      }>(params.id);
    if (!tournament) return jsonError("Tournament not found.", 404);

    const effectiveRoomId = body.roomId !== undefined ? body.roomId : tournament.room_id;
    if (body.notifyRoom && !effectiveRoomId) {
      return jsonError("Set a room ID before publishing the lobby.", 400);
    }

    // Lobby timing: credentials (and any push about them) only become
    // publishable inside the final 20 minutes — earlier they'd sit in the
    // tray long enough to be scouted. Gate on an actual credential *change*
    // so stream-only edits, no-op saves and clearing the room still work.
    // A start-time edit in this request is evaluated at its NEW time.
    const nextStartsAt = body.startsAt ? new Date(body.startsAt).toISOString() : tournament.starts_at;
    const startsAtMs = Date.parse(nextStartsAt);
    const phase = Number.isFinite(startsAtMs) ? lobbyPhase(startsAtMs) : "reveal";
    if (phase === "too_early") {
      const changedRoomId =
        body.roomId !== undefined && (body.roomId ?? "") !== (tournament.room_id ?? "");
      const changedPassword =
        body.roomPassword !== undefined && (body.roomPassword ?? "") !== (tournament.room_password ?? "");
      const writesCredentials = (changedRoomId || changedPassword) && Boolean(effectiveRoomId?.trim());
      if (writesCredentials || body.notifyRoom) {
        const mins = Math.max(1, Math.ceil((startsAtMs - Date.now()) / 60_000));
        return jsonError(
          `Room details unlock ${LOBBY_PUBLISH_WINDOW_MS / 60_000} minutes before the tournament starts (in ~${mins} min).`,
          409
        );
      }
    }

    // C16: completion is only reachable via results/finalize (which settle
    // standings + prizes), never a bare status flip.
    if (body.status === "COMPLETED") {
      return jsonError("Publish results to complete a tournament.", 409);
    }

    const sets: string[] = [];
    const vals: (string | number | null)[] = [];
    if (body.status) {
      sets.push("status = ?");
      vals.push(body.status);
    }
    if (body.roomId !== undefined) {
      sets.push("room_id = ?");
      vals.push(body.roomId);
    }
    if (body.roomPassword !== undefined) {
      sets.push("room_password = ?");
      vals.push(body.roomPassword);
    }
    if (body.streamUrl !== undefined) {
      sets.push("stream_url = ?");
      vals.push(body.streamUrl);
    }
    if (body.featured !== undefined) {
      sets.push("featured = ?");
      vals.push(body.featured ? 1 : 0);
    }
    if (body.title !== undefined) {
      sets.push("title = ?");
      vals.push(body.title);
    }
    if (body.description !== undefined) {
      sets.push("description = ?");
      vals.push(body.description);
    }
    if (body.gameId !== undefined) {
      const game = await db.prepare("SELECT id FROM games WHERE id = ?").get(body.gameId);
      if (!game) return jsonError("Unknown game.", 404);
      sets.push("game_id = ?");
      vals.push(body.gameId);
    }
    if (body.format !== undefined) {
      sets.push("format = ?");
      vals.push(body.format);
    }
    if (body.mode !== undefined) {
      sets.push("mode = ?");
      vals.push(body.mode);
    }
    if (body.map !== undefined) {
      sets.push("map = ?");
      vals.push(body.map);
    }
    if (body.platform !== undefined) {
      sets.push("platform = ?");
      vals.push(body.platform);
    }
    if (body.rules !== undefined) {
      sets.push("rules = ?");
      vals.push(JSON.stringify(body.rules));
    }
    if (body.startsAt !== undefined) {
      sets.push("starts_at = ?");
      vals.push(nextStartsAt);
    }
    if (body.entryFeePaise !== undefined) {
      sets.push("entry_fee = ?");
      vals.push(body.entryFeePaise);
    }
    if (body.prizePoolPaise !== undefined) {
      // Keep the payout slices in sync with the pool (default 50/30/20).
      const breakdown = [
        { place: "1st", amount: Math.round(body.prizePoolPaise * 0.5) },
        { place: "2nd", amount: Math.round(body.prizePoolPaise * 0.3) },
        { place: "3rd", amount: Math.round(body.prizePoolPaise * 0.2) },
      ];
      sets.push("prize_pool = ?", "prize_breakdown = ?");
      vals.push(body.prizePoolPaise, JSON.stringify(breakdown));
    }
    if (body.maxSlots !== undefined) {
      const filled = await db
        .prepare("SELECT COUNT(*) c FROM registrations WHERE tournament_id = ? AND status = 'CONFIRMED'")
        .get<{ c: number }>(params.id);
      if ((filled?.c ?? 0) > body.maxSlots) {
        return jsonError(`Max slots can't be below the ${filled?.c} confirmed registrations.`, 409);
      }
      sets.push("max_slots = ?");
      vals.push(body.maxSlots);
    }
    if (!sets.length && !body.notifyRoom) return jsonError("Nothing to update.", 400);

    await db.transaction(async (tx) => {
      if (sets.length) {
        await tx.prepare(`UPDATE tournaments SET ${sets.join(", ")} WHERE id = ?`).run(...vals, params.id);
      }
      if (body.status === "CANCELLED" && tournament.status !== "CANCELLED") {
        await refundWalletEntries(tx, params.id, tournament.title, "tournament cancelled");
      }
      if (body.notifyRoom) {
        const regs = await tx
          .prepare("SELECT user_id FROM registrations WHERE tournament_id = ? AND status = 'CONFIRMED'")
          .all<{ user_id: string }>(params.id);
        if (phase === "countdown") {
          // 20→5 min out: announce the countdown WITHOUT the credentials in
          // any visible text. The push is data-only so the device renders a
          // native chronometer and arms an alarm for T-5; the credentials ride
          // along in the data payload only (TLS to the registrant's own
          // device), never in the tray or the in-app row before the reveal.
          const title = `Lobby countdown — ${tournament.title}`;
          const bodyText = `Starts ${timeUntil(tournament.starts_at)} from now. Room ID and password reveal at the 5-minute mark.`;
          const data = {
            tournamentId: tournament.id,
            tournamentTitle: tournament.title,
            startsAtMs: String(startsAtMs),
            revealAtMs: String(lobbyRevealAtMs(startsAtMs)),
            roomId: effectiveRoomId ?? "",
            roomPassword:
              (body.roomPassword !== undefined ? body.roomPassword : tournament.room_password) ?? "",
            title,
            body: bodyText,
          };
          for (const r of regs) {
            await notifyUsers(tx, [r.user_id], title, bodyText, "lobby_countdown", {
              dataOnly: true,
              data,
            });
          }
        } else {
          // T-5 or later: reveal now — credentials go straight into the tray.
          const password =
            (body.roomPassword !== undefined ? body.roomPassword : tournament.room_password) ?? "";
          const bodyText = `${tournament.title} — the room is live. Room ID: ${effectiveRoomId}${
            password ? ` · Password: ${password}` : ""
          }. Join the lobby!`;
          for (const r of regs) {
            await notifyUsers(tx, [r.user_id], "Lobby is open", bodyText, "tournament");
          }
        }
      }
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleRouteError(err);
  }
}

/** Admin: permanently delete a tournament and everything attached to it. */
export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const session = await getSession();
    // C8: hard delete is admin-only...
    if (!session || session.role !== "ADMIN") {
      return jsonError("Admin access required.", 403);
    }
    const db = getDb();
    const t = await db
      .prepare("SELECT id, status, title FROM tournaments WHERE id = ?")
      .get<{ id: string; status: string; title: string }>(params.id);
    if (!t) return jsonError("Tournament not found.", 404);
    // ...and refused once money moved or results are published (no audit loss / prize clawback).
    if (t.status === "COMPLETED") {
      return jsonError("Cannot delete a completed tournament.", 409);
    }
    // Wallet entries are refundable, so only real gateway money blocks a delete.
    const money = await db
      .prepare("SELECT COUNT(*) c FROM payments WHERE tournament_id = ? AND gateway != 'wallet'")
      .get<{ c: number }>(params.id);
    if ((money?.c ?? 0) > 0) {
      return jsonError("Cannot delete a tournament that has payment records.", 409);
    }

    await db.transaction(async (tx) => {
      // Give wallet-paid entry fees back before the rows disappear.
      await refundWalletEntries(tx, params.id, t.title, "tournament deleted");
      await tx.prepare("DELETE FROM payments WHERE tournament_id = ? AND gateway = 'wallet'").run(params.id);
      // per-map scores hang off matches, not the tournament — remove first
      await tx
        .prepare(
          "DELETE FROM match_results WHERE match_id IN (SELECT id FROM matches WHERE tournament_id = ?)"
        )
        .run(params.id);
      await tx.prepare("DELETE FROM matches WHERE tournament_id = ?").run(params.id);
      await tx.prepare("DELETE FROM registrations WHERE tournament_id = ?").run(params.id);
      await tx.prepare("DELETE FROM leaderboard_entries WHERE tournament_id = ?").run(params.id);
      // payments blocked above; nothing to delete. wallet audit is untouched.
      await tx.prepare("DELETE FROM tournaments WHERE id = ?").run(params.id);
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleRouteError(err);
  }
}
